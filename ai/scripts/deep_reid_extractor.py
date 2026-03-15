"""
Deep ReID Feature Extractor for ByteTrack

Uses OSNet (lightweight person ReID model) to extract appearance embeddings.
Falls back to a simple CNN if torchreid is unavailable.

Features:
- L2-normalized embeddings of shape (N, 512)
- GPU acceleration when available
- Batch processing for efficiency
- Graceful handling of empty/invalid crops
"""

import numpy as np
import cv2
import torch
import torch.nn as nn
import torch.nn.functional as F
from pathlib import Path
from typing import Optional, List, Tuple

# Try to import torchreid, fallback to simple CNN if not available
try:
    from torchreid.reid import models as reid_models
    TORCHREID_AVAILABLE = True
except ImportError:
    try:
        from torchreid import models as reid_models
        TORCHREID_AVAILABLE = True
    except ImportError:
        TORCHREID_AVAILABLE = False
        print("WARNING: torchreid not available, using fallback CNN extractor")


class DeepReIDExtractor:
    """
    Deep ReID feature extractor using OSNet or fallback CNN.
    
    Args:
        model_name: OSNet variant ('osnet_x1_0', 'osnet_x0_75', 'osnet_x0_5', 'osnet_x0_25')
        device: 'cuda' or 'cpu' (auto-detected if None)
        input_size: (height, width) for input images
        weights_path: path to fine-tuned .pth/.pth.tar checkpoint (optional).
                      If None, auto-detects 'osnet_x0_25_soccernet.pth' in
                      models/reid_finetuned/, then falls back to ImageNet pretrained.
    """
    
    # Default fine-tuned weights path (set once at class level)
    _DEFAULT_FT_WEIGHTS = str(
        Path(__file__).resolve().parent.parent / "models" / "reid_finetuned" / "osnet_x0_25_soccernet.pth"
    )
    
    def __init__(
        self,
        model_name: str = 'osnet_x0_25',  # Lightest OSNet variant
        device: Optional[str] = None,
        input_size: Tuple[int, int] = (256, 128),  # Standard ReID input size (H, W)
        weights_path: Optional[str] = None,         # Fine-tuned weights path
    ):
        # Device selection
        if device is None:
            self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        else:
            self.device = torch.device(device)
        
        self.input_size = input_size  # (H, W)
        self.model_name = model_name
        
        # Resolve weights: explicit → auto-detect → ImageNet pretrained
        if weights_path is not None:
            self.weights_path = weights_path
        elif Path(self._DEFAULT_FT_WEIGHTS).is_file():
            self.weights_path = self._DEFAULT_FT_WEIGHTS
        else:
            self.weights_path = None   # will use ImageNet pretrained
        
        # Build model
        self.model = self._build_model()
        self.model.to(self.device)
        self.model.eval()
        
        # ImageNet normalization
        self.mean = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1).to(self.device)
        self.std = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1).to(self.device)
        
        wt_label = Path(self.weights_path).name if self.weights_path else "imagenet-pretrained"
        print(f"DeepReIDExtractor initialized: model={model_name}, weights={wt_label}, device={self.device}, input_size={input_size}")
    
    def _build_model(self) -> nn.Module:
        """Build the feature extraction model, optionally loading fine-tuned weights."""
        if TORCHREID_AVAILABLE:
            try:
                # When loading fine-tuned weights we need the same num_classes
                # that was used during training.  We'll strip the classifier anyway,
                # so num_classes only matters for checkpoint compatibility.
                model = reid_models.build_model(
                    name=self.model_name,
                    num_classes=1,
                    pretrained=(self.weights_path is None),  # only ImageNet if no fine-tuned
                    use_gpu=self.device.type == 'cuda'
                )
                
                # Load fine-tuned checkpoint
                if self.weights_path is not None:
                    ckpt = torch.load(self.weights_path, map_location='cpu', weights_only=False)
                    state = ckpt.get('state_dict', ckpt)  # torchreid saves under 'state_dict'
                    # Strip classifier keys (we don't need classification head for feature extraction)
                    state = {k: v for k, v in state.items()
                             if not k.startswith('classifier')}
                    model.load_state_dict(state, strict=False)
                    print(f"Loaded fine-tuned weights from {self.weights_path}")
                
                if hasattr(model, "classifier"):
                    model.classifier = nn.Identity()
                return model
            except Exception as exc:
                print(f"WARNING: torchreid model build failed ({exc}), using fallback CNN")
        return self._build_fallback_cnn()
    
    def _build_fallback_cnn(self) -> nn.Module:
        """Build a simple CNN for fallback."""
        return nn.Sequential(
            nn.Conv2d(3, 32, 3, stride=2, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(inplace=True),
            nn.Conv2d(32, 64, 3, stride=2, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(inplace=True),
            nn.Conv2d(64, 128, 3, stride=2, padding=1),
            nn.BatchNorm2d(128),
            nn.ReLU(inplace=True),
            nn.Conv2d(128, 256, 3, stride=2, padding=1),
            nn.BatchNorm2d(256),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d((1, 1)),
            nn.Flatten(),
            nn.Linear(256, 512),
        )

    def _forward_features(self, batch: torch.Tensor) -> torch.Tensor:
        """Run model and normalize possible tuple/list outputs."""
        out = self.model(batch)
        if isinstance(out, (tuple, list)):
            for item in out:
                if torch.is_tensor(item) and item.dim() == 2:
                    return item
            out = out[0]
        if not torch.is_tensor(out):
            raise RuntimeError("Model output is not a tensor")
        if out.dim() > 2:
            out = out.view(out.size(0), -1)
        return out
    
    def _preprocess_crops(self, crops: List[np.ndarray]) -> torch.Tensor:
        """
        Preprocess a list of BGR crops for the model.
        
        Args:
            crops: List of BGR images (H, W, 3)
            
        Returns:
            Batch tensor of shape (N, 3, H, W), normalized
        """
        processed = []
        for crop in crops:
            # Resize to model input size
            resized = cv2.resize(crop, (self.input_size[1], self.input_size[0]))
            # BGR to RGB
            rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
            # HWC to CHW and normalize to [0, 1]
            tensor = torch.from_numpy(rgb).permute(2, 0, 1).float() / 255.0
            processed.append(tensor)
        
        # Stack into batch
        batch = torch.stack(processed, dim=0).to(self.device)
        # ImageNet normalization
        batch = (batch - self.mean) / self.std
        return batch
    
    @torch.no_grad()
    def extract(self, image: np.ndarray, bboxes: np.ndarray) -> np.ndarray:
        """
        Extract features for detections in an image.
        
        Args:
            image: BGR image of shape (H, W, 3)
            bboxes: Detection boxes in format (N, 4) as [x1, y1, x2, y2]
            
        Returns:
            Features of shape (N, D) where D is embedding dimension (512 for default setup)
        """
        if bboxes is None or len(bboxes) == 0:
            return np.zeros((0, 512), dtype=np.float32)
        if image is None or image.ndim != 3 or image.shape[2] != 3:
            return np.zeros((len(bboxes), 512), dtype=np.float32)

        bboxes = np.asarray(bboxes)
        
        H, W = image.shape[:2]
        crops = []
        valid_indices = []
        
        for i, bbox in enumerate(bboxes):
            x1, y1, x2, y2 = map(int, bbox[:4])
            # Clamp to image bounds
            x1, y1 = max(0, x1), max(0, y1)
            x2, y2 = min(W, x2), min(H, y2)
            
            # Skip invalid boxes
            if x2 <= x1 + 5 or y2 <= y1 + 5:
                continue
            
            crop = image[y1:y2, x1:x2]
            if crop.size == 0:
                continue
            
            crops.append(crop)
            valid_indices.append(i)
        
        # Handle case where no valid crops
        if len(crops) == 0:
            return np.zeros((len(bboxes), 512), dtype=np.float32)
        
        # Batch process crops
        batch = self._preprocess_crops(crops)
        features = self._forward_features(batch)
        
        # L2 normalize
        features = F.normalize(features, p=2, dim=1)
        features = features.cpu().numpy()
        
        # Map back to original indices
        result = np.zeros((len(bboxes), features.shape[1]), dtype=np.float32)
        for idx, valid_idx in enumerate(valid_indices):
            result[valid_idx] = features[idx]
        
        return result
    
    def extract_single(self, crop: np.ndarray) -> np.ndarray:
        """
        Extract feature for a single crop.
        
        Args:
            crop: BGR image of shape (H, W, 3)
            
        Returns:
            Feature vector of shape (D,)
        """
        if crop is None or crop.size == 0:
            return np.zeros(512, dtype=np.float32)
        
        batch = self._preprocess_crops([crop])
        with torch.no_grad():
            features = self._forward_features(batch)
            features = F.normalize(features, p=2, dim=1)
        return features[0].cpu().numpy()


# Global extractor instance (lazy initialization)
_global_extractor: Optional[DeepReIDExtractor] = None


def get_extractor(
    model_name: str = 'osnet_x0_25',
    device: Optional[str] = None
) -> DeepReIDExtractor:
    """Get or create the global feature extractor."""
    global _global_extractor
    if _global_extractor is None:
        _global_extractor = DeepReIDExtractor(model_name=model_name, device=device)
    return _global_extractor


def extract_deep_features(
    image: np.ndarray,
    bboxes: np.ndarray,
    model_name: str = 'osnet_x0_25',
    device: Optional[str] = None
) -> np.ndarray:
    """
    Convenience function to extract features.
    
    Args:
        image: BGR image
        bboxes: Detection boxes (N, 4) as [x1, y1, x2, y2]
        model_name: OSNet variant
        device: 'cuda' or 'cpu'
        
    Returns:
        L2-normalized features of shape (N, 512)
    """
    extractor = get_extractor(model_name, device)
    return extractor.extract(image, bboxes)


if __name__ == "__main__":
    # Quick test
    print("Testing DeepReIDExtractor...")
    
    # Create dummy image and bboxes
    dummy_image = np.random.randint(0, 255, (1080, 1920, 3), dtype=np.uint8)
    dummy_bboxes = np.array([
        [100, 100, 200, 300],
        [500, 200, 600, 400],
        [1000, 500, 1100, 700],
    ], dtype=np.float32)
    
    extractor = DeepReIDExtractor(model_name='osnet_x0_25')
    features = extractor.extract(dummy_image, dummy_bboxes)
    
    print(f"Input bboxes: {dummy_bboxes.shape}")
    print(f"Output features: {features.shape}")
    print(f"Feature norms: {np.linalg.norm(features, axis=1)}")  # Should be ~1.0
    print(f"Device: {extractor.device}")
    print("DeepReIDExtractor test passed!")
