"""
Jersey number recogniser — inference module.

Loads a trained EfficientNet-B0 classifier and provides:
  - per-crop prediction
  - multi-frame majority voting per track ID
"""

import torch
import torch.nn as nn
from torchvision import transforms, models
from PIL import Image
import numpy as np
from collections import Counter
from pathlib import Path


# Default model path
_DEFAULT_MODEL = Path(__file__).resolve().parent.parent / "using_models" / "jersey" / "jersey_efficientnet_b0.pth"

# Must match training config
_INPUT_H, _INPUT_W = 256, 128
_NUM_CLASSES = 100


class JerseyRecogniser:
    """
    Recognises jersey numbers from player crops using a trained CNN
    with multi-frame majority voting.
    """

    def __init__(self, model_path=None, device=None, conf_threshold=0.7,
                 min_votes=10, min_vote_ratio=0.4):
        """
        Args:
            model_path:      path to checkpoint
            device:          torch device (auto-detected if None)
            conf_threshold:  minimum softmax confidence to accept a prediction
            min_votes:       minimum confident votes required to assign a number
            min_vote_ratio:  winner must have >= this fraction of total votes
        """
        if model_path is None:
            model_path = _DEFAULT_MODEL
        model_path = Path(model_path)

        if device is None:
            self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        else:
            self.device = torch.device(device)

        self.conf_threshold = conf_threshold
        self.min_votes = min_votes
        self.min_vote_ratio = min_vote_ratio

        # Load model
        checkpoint = torch.load(model_path, map_location=self.device, weights_only=True)
        num_classes = checkpoint.get('num_classes', _NUM_CLASSES)
        input_size = checkpoint.get('input_size', (_INPUT_H, _INPUT_W))
        self._input_h, self._input_w = input_size

        self.model = models.efficientnet_b0(weights=None)
        in_features = self.model.classifier[1].in_features
        self.model.classifier = nn.Sequential(
            nn.Dropout(0.4),
            nn.Linear(in_features, num_classes),
        )
        self.model.load_state_dict(checkpoint['model_state_dict'])
        self.model.to(self.device)
        self.model.eval()

        self.transform = transforms.Compose([
            transforms.Resize((self._input_h, self._input_w)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])

        # Per-track vote accumulator: {track_id: [predicted_number, ...]}
        self._votes = {}

        print(f"[JerseyRecogniser] loaded from {model_path.name}  "
              f"(val_acc={checkpoint.get('val_acc', 0):.2%}, device={self.device})")

    # ------------------------------------------------------------------
    # Crop extraction helper (reusable across main.py / diagnose_jersey)
    # ------------------------------------------------------------------

    @staticmethod
    def extract_crop(frame, bbox, min_w=15, min_h=40):
        """Extract a player crop from *frame* given a ``[x1, y1, x2, y2]`` bbox.

        Returns the BGR numpy crop, or ``None`` if the bounding box is too
        small (below *min_w* x *min_h* pixels) or invalid.
        """
        x1, y1, x2, y2 = [int(v) for v in bbox]
        x1 = max(0, x1)
        y1 = max(0, y1)
        x2 = min(frame.shape[1], x2)
        y2 = min(frame.shape[0], y2)
        w, h = x2 - x1, y2 - y1
        if w <= min_w or h <= min_h:
            return None
        return frame[y1:y2, x1:x2]

    def predict_crop(self, crop_bgr):
        """
        Predict jersey number from a single BGR crop (numpy array).

        Returns:
            (predicted_number, confidence) or (None, 0.0) if below threshold
        """
        # BGR -> RGB -> PIL
        crop_rgb = crop_bgr[:, :, ::-1]
        pil_img = Image.fromarray(crop_rgb)
        tensor = self.transform(pil_img).unsqueeze(0).to(self.device)

        with torch.no_grad():
            logits = self.model(tensor)
            probs = torch.softmax(logits, dim=1)
            conf, pred = probs.max(dim=1)

        conf_val = conf.item()
        pred_val = pred.item()

        if conf_val < self.conf_threshold:
            return None, conf_val
        return pred_val, conf_val

    def predict_batch(self, crops_bgr):
        """
        Predict jersey numbers for a batch of BGR crops.

        Args:
            crops_bgr: list of numpy arrays (BGR)

        Returns:
            list of (predicted_number_or_None, confidence)
        """
        if not crops_bgr:
            return []

        tensors = []
        for crop in crops_bgr:
            crop_rgb = crop[:, :, ::-1]
            pil_img = Image.fromarray(crop_rgb)
            tensors.append(self.transform(pil_img))

        batch = torch.stack(tensors).to(self.device)

        with torch.no_grad():
            logits = self.model(batch)
            probs = torch.softmax(logits, dim=1)
            confs, preds = probs.max(dim=1)

        results = []
        for i in range(len(crops_bgr)):
            c = confs[i].item()
            p = preds[i].item()
            if c < self.conf_threshold:
                results.append((None, c))
            else:
                results.append((p, c))
        return results

    def update_track(self, track_id, crop_bgr):
        """
        Feed a crop for a track — accumulates votes for majority voting.

        Returns:
            (predicted_number_or_None, confidence) for this single frame
        """
        pred, conf = self.predict_crop(crop_bgr)
        if pred is not None:
            if track_id not in self._votes:
                self._votes[track_id] = []
            self._votes[track_id].append(pred)
        return pred, conf

    def get_jersey_number(self, track_id):
        """
        Get the majority-voted jersey number for a track.

        Returns:
            int (jersey number) or None if insufficient confident predictions
        """
        votes = self._votes.get(track_id, [])
        if len(votes) < self.min_votes:
            return None
        counter = Counter(votes)
        best_num, best_count = counter.most_common(1)[0]
        # Winner must dominate the vote pool
        if best_count / len(votes) < self.min_vote_ratio:
            return None
        return best_num

    def get_all_jersey_numbers(self):
        """
        Get majority-voted jersey numbers for all tracks.

        Returns:
            dict {track_id: jersey_number_or_None}
        """
        result = {}
        for track_id in self._votes:
            result[track_id] = self.get_jersey_number(track_id)
        return result

    def reset(self):
        """Clear all accumulated votes (call between videos)."""
        self._votes.clear()
