"""
Configuration loader for the foul detector.

Reads a YAML file and exposes values through a nested namespace object
so that config fields can be accessed with dot notation:

    cfg = load_config("configs/default.yaml")
    print(cfg.dataset.clip_len)   # 16
"""

from __future__ import annotations

import copy
import os
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, Optional, Union

import yaml


# ── helpers ────────────────────────────────────────────────────────────

def _dict_to_namespace(d: Dict[str, Any]) -> SimpleNamespace:
    """Recursively convert a nested dict into SimpleNamespace."""
    ns = SimpleNamespace()
    for k, v in d.items():
        if isinstance(v, dict):
            setattr(ns, k, _dict_to_namespace(v))
        else:
            setattr(ns, k, v)
    return ns


def _namespace_to_dict(ns: SimpleNamespace) -> Dict[str, Any]:
    """Convert a SimpleNamespace back to a plain dict."""
    d: Dict[str, Any] = {}
    for k, v in vars(ns).items():
        if isinstance(v, SimpleNamespace):
            d[k] = _namespace_to_dict(v)
        else:
            d[k] = v
    return d


def _deep_merge(base: dict, override: dict) -> dict:
    """Recursively merge *override* into *base* (mutates base)."""
    for k, v in override.items():
        if k in base and isinstance(base[k], dict) and isinstance(v, dict):
            _deep_merge(base[k], v)
        else:
            base[k] = v
    return base


# ── public API ─────────────────────────────────────────────────────────

def load_config(
    path: Union[str, Path, None] = None,
    overrides: Optional[Dict[str, Any]] = None,
) -> SimpleNamespace:
    """Load a YAML config file and return a dotted namespace.

    Parameters
    ----------
    path : str | Path
        Path to the YAML config file.
    overrides : dict, optional
        Flat or nested dict of values that override the file contents.

    Returns
    -------
    SimpleNamespace
        Config object with dot-access to all fields.
    """
    path = Path(path) if path is not None else Path(__file__).resolve().parent.parent / "configs" / "default.yaml"
    if not path.exists():
        raise FileNotFoundError(f"Config file not found: {path}")

    with open(path, "r", encoding="utf-8") as fh:
        raw: dict = yaml.safe_load(fh)

    if overrides:
        raw = _deep_merge(raw, overrides)

    cfg = _dict_to_namespace(raw)

    # ── resolve paths relative to foul/ root ───────────────────────
    # The foul root is determined by going up from src/ to foul/
    foul_root = Path(__file__).resolve().parent.parent
    cfg.project.root_dir = str(foul_root)
    cfg.project.dataset_dir = str(foul_root / raw["project"]["dataset_dir"])
    cfg.project.output_dir = str(foul_root / raw["project"]["output_dir"])
    cfg.project.log_dir = str(foul_root / raw["project"]["log_dir"])

    # Resolve paths section (checkpoint_dir, tensorboard_dir, etc.)
    if hasattr(cfg, "paths"):
        paths_raw = raw.get("paths", {})
        if "checkpoint_dir" in paths_raw:
            cfg.paths.checkpoint_dir = str(foul_root / paths_raw["checkpoint_dir"])
        if "tensorboard_dir" in paths_raw:
            cfg.paths.tensorboard_dir = str(foul_root / paths_raw["tensorboard_dir"])
        if "features_dir" in paths_raw:
            cfg.paths.features_dir = str(foul_root / paths_raw["features_dir"])

    # Ensure output dirs exist
    os.makedirs(cfg.project.output_dir, exist_ok=True)
    os.makedirs(cfg.project.log_dir, exist_ok=True)
    if hasattr(cfg, "paths"):
        os.makedirs(cfg.paths.checkpoint_dir, exist_ok=True)
        os.makedirs(cfg.paths.tensorboard_dir, exist_ok=True)
        if hasattr(cfg.paths, "features_dir"):
            os.makedirs(cfg.paths.features_dir, exist_ok=True)

    return cfg


def config_to_dict(cfg: SimpleNamespace) -> Dict[str, Any]:
    """Utility: convert config namespace back to dict (e.g. for logging)."""
    return _namespace_to_dict(cfg)
