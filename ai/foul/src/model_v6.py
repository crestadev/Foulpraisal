"""
Foul Detector v6 — MViTv2-Tiny Fine-Tuned Multi-View Model.

Architecture:
    1. MViTv2-Tiny backbone with partial fine-tuning (stages 2-3 unfrozen)
    2. Temporal Transformer aggregates frames within each view
    3. Multi-View Transformer fuses information across camera angles
    4. Binary classification head outputs foul probability

Input convention:
    video: (B, V, T, C, H, W)    batch, views, frames, channels, h, w
    view_mask: (B, V) bool        True for real views, False for padding
"""

from __future__ import annotations

import math
from types import SimpleNamespace
from typing import Dict, List, Optional, Tuple

import torch
import torch.nn as nn
import timm


# ── Transformer modules (reused from v5) ──────────────────────────────

class TemporalTransformer(nn.Module):
    """Lightweight transformer that aggregates frame-level features temporally."""

    def __init__(self, dim: int, num_layers: int, num_heads: int, dropout: float = 0.1, max_len: int = 64):
        super().__init__()
        self.pos_embed = nn.Parameter(torch.randn(1, max_len, dim) * 0.02)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=dim, nhead=num_heads, dim_feedforward=dim * 2,
            dropout=dropout, activation="gelu", batch_first=True, norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.norm = nn.LayerNorm(dim)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        T = x.size(1)
        x = x + self.pos_embed[:, :T, :]
        x = self.encoder(x)
        x = self.norm(x.mean(dim=1))
        return x


class MultiViewTransformer(nn.Module):
    """Attention-based fusion across multiple camera views."""

    def __init__(self, dim: int, num_layers: int, num_heads: int, dropout: float = 0.1, max_views: int = 8):
        super().__init__()
        self.view_embed = nn.Parameter(torch.randn(1, max_views, dim) * 0.02)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=dim, nhead=num_heads, dim_feedforward=dim * 2,
            dropout=dropout, activation="gelu", batch_first=True, norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.norm = nn.LayerNorm(dim)

    def forward(self, x: torch.Tensor, view_mask: Optional[torch.Tensor] = None) -> torch.Tensor:
        V = x.size(1)
        x = x + self.view_embed[:, :V, :]
        pad_mask = None
        if view_mask is not None:
            pad_mask = ~view_mask
        x = self.encoder(x, src_key_padding_mask=pad_mask)
        x = self.norm(x)
        if view_mask is not None:
            mask_f = view_mask.unsqueeze(-1).float()
            x = (x * mask_f).sum(dim=1) / mask_f.sum(dim=1).clamp(min=1)
        else:
            x = x.mean(dim=1)
        return x


# ── Main model ─────────────────────────────────────────────────────────

class FoulDetectorV6(nn.Module):
    """Multi-view temporal foul detector with partially fine-tuned MViTv2 backbone."""

    def __init__(self, cfg: SimpleNamespace):
        super().__init__()
        mcfg = cfg.model
        self.feat_dim: int = mcfg.backbone_feature_dim

        # ── MViTv2-Tiny backbone ──
        self.backbone = timm.create_model(
            mcfg.backbone, pretrained=True, num_classes=0,
        )

        # Freeze specified stages
        freeze_stages = getattr(mcfg, "freeze_stages", [])
        self._frozen_stage_names = []
        num_stages = len(self.backbone.stages)
        if freeze_stages:
            # Freeze patch_embed
            for p in self.backbone.patch_embed.parameters():
                p.requires_grad = False
            self._frozen_stage_names.append("patch_embed")
            # Freeze specified stages
            for stage_idx in freeze_stages:
                stage = self.backbone.stages[stage_idx]
                for p in stage.parameters():
                    p.requires_grad = False
                self._frozen_stage_names.append(f"stages.{stage_idx}")

        # Check if entire backbone is frozen (all stages + patch_embed)
        self._backbone_fully_frozen = (len(freeze_stages) >= num_stages)
        if self._backbone_fully_frozen:
            # Also freeze norm and any remaining backbone params
            for p in self.backbone.parameters():
                p.requires_grad = False

        # ── Temporal Transformer ──
        self.temporal = TemporalTransformer(
            dim=self.feat_dim,
            num_layers=mcfg.temporal_layers,
            num_heads=mcfg.temporal_heads,
            dropout=mcfg.temporal_dropout,
        )

        # ── Multi-View Transformer ──
        self.multiview = MultiViewTransformer(
            dim=self.feat_dim,
            num_layers=mcfg.multiview_layers,
            num_heads=mcfg.multiview_heads,
            dropout=mcfg.multiview_dropout,
        )

        # ── Classification head ──
        self.head = nn.Sequential(
            nn.LayerNorm(self.feat_dim),
            nn.Dropout(p=mcfg.head_dropout),
            nn.Linear(self.feat_dim, mcfg.num_classes),
        )

    def forward(
        self,
        video: torch.Tensor,
        view_mask: Optional[torch.Tensor] = None,
    ) -> torch.Tensor:
        """
        video: (B, V, T, C, H, W)
        view_mask: (B, V) bool — True for real views
        Returns: (B, 1) logits
        """
        B, V, T, C, H, W = video.shape

        # 1) Flatten all frames through backbone
        frames = video.reshape(B * V * T, C, H, W)
        if self._backbone_fully_frozen:
            with torch.no_grad():
                frame_features = self.backbone(frames)  # (B*V*T, D)
        else:
            frame_features = self.backbone(frames)  # (B*V*T, D)
        frame_features = frame_features.reshape(B * V, T, self.feat_dim)

        # 2) Temporal aggregation per view
        view_features = self.temporal(frame_features)  # (B*V, D)
        view_features = view_features.reshape(B, V, self.feat_dim)

        # 3) Multi-view fusion
        fused = self.multiview(view_features, view_mask)  # (B, D)

        # 4) Classification
        return self.head(fused)

    def train(self, mode: bool = True):
        """Override to keep frozen stages in eval mode (for BatchNorm etc.)."""
        super().train(mode)
        if mode:
            # Keep frozen parts in eval mode
            self.backbone.patch_embed.eval()
            for name in self._frozen_stage_names:
                if name.startswith("stages."):
                    idx = int(name.split(".")[1])
                    self.backbone.stages[idx].eval()
        return self

    def get_param_groups(self, backbone_lr: float, head_lr: float, weight_decay: float) -> list:
        """Create parameter groups with differential learning rates."""
        backbone_params = []
        head_params = []

        for name, param in self.named_parameters():
            if not param.requires_grad:
                continue
            if name.startswith("backbone."):
                backbone_params.append(param)
            else:
                head_params.append(param)

        groups = []
        if backbone_params:
            groups.append({
                "params": backbone_params,
                "lr": backbone_lr,
                "weight_decay": weight_decay,
                "name": "backbone",
            })
        if head_params:
            groups.append({
                "params": head_params,
                "lr": head_lr,
                "weight_decay": weight_decay,
                "name": "head",
            })
        return groups

    def count_params(self) -> Dict[str, int]:
        total = sum(p.numel() for p in self.parameters())
        trainable = sum(p.numel() for p in self.parameters() if p.requires_grad)
        return {"total": total, "trainable": trainable, "frozen": total - trainable}


def build_model_v6(cfg: SimpleNamespace) -> FoulDetectorV6:
    return FoulDetectorV6(cfg)
