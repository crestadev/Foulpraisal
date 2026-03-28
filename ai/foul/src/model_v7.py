"""
Foul Detector v7 — Lightweight Head for R(2+1)D-18 Features.

Takes pre-extracted clip-level features (512-dim per clip) and does:
    1. Linear projection  512 → project_dim
    2. Multi-view fusion (mean-pool or attention)
    3. Classification head → binary foul/no-foul

V7:  ~66K params (project_dim=128, mean-pool)
V7b: ~400K params (project_dim=256, attention fusion)
"""

from __future__ import annotations

import torch
import torch.nn as nn
import torch.nn.functional as F
from types import SimpleNamespace
from typing import Dict, Optional


class FoulDetectorV7(nn.Module):
    """Multi-view foul classifier on pre-extracted video features."""

    def __init__(self, cfg: SimpleNamespace):
        super().__init__()
        mcfg = cfg.model
        feat_dim: int = mcfg.backbone_feature_dim   # 512
        proj_dim: int = mcfg.project_dim             # 128 or 256

        self.project = nn.Sequential(
            nn.Linear(feat_dim, proj_dim),
            nn.ReLU(inplace=True),
            nn.LayerNorm(proj_dim),
        )

        self.use_attn = getattr(mcfg, "use_view_attention", False)
        if self.use_attn:
            attn_heads = getattr(mcfg, "attn_heads", 4)
            self.view_attn = nn.MultiheadAttention(
                proj_dim, num_heads=attn_heads, batch_first=True, dropout=0.1,
            )
            self.attn_norm = nn.LayerNorm(proj_dim)

        self.head = nn.Sequential(
            nn.Dropout(p=mcfg.head_dropout),
            nn.Linear(proj_dim, mcfg.num_classes),
        )

    def forward(
        self,
        features: torch.Tensor,
        view_mask: Optional[torch.Tensor] = None,
    ) -> torch.Tensor:
        """
        features: (B, V, D)  — B actions, V views, D=512
        view_mask: (B, V) bool — True for real views
        Returns: (B, 1) logits
        """
        x = self.project(features)  # (B, V, proj_dim)

        if self.use_attn:
            pad_mask = ~view_mask if view_mask is not None else None
            attn_out, _ = self.view_attn(x, x, x, key_padding_mask=pad_mask)
            x = self.attn_norm(x + attn_out)  # residual + norm

        # Masked mean-pool across views
        if view_mask is not None:
            mask_f = view_mask.unsqueeze(-1).float()  # (B, V, 1)
            x = (x * mask_f).sum(dim=1) / mask_f.sum(dim=1).clamp(min=1)
        else:
            x = x.mean(dim=1)  # (B, proj_dim)

        return self.head(x)  # (B, 1)

    def count_params(self) -> Dict[str, int]:
        total = sum(p.numel() for p in self.parameters())
        trainable = sum(p.numel() for p in self.parameters() if p.requires_grad)
        return {"total": total, "trainable": trainable, "frozen": total - trainable}


def build_model_v7(cfg: SimpleNamespace) -> FoulDetectorV7:
    return FoulDetectorV7(cfg)
