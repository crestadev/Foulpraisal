"""
Label handling for the MVFouls dataset.

Centralises all label mapping logic so the dataset class stays clean.
Supports four label modes:
    - binary:    foul (1) vs no-foul (0)
    - severity:  3-class  – No card / Yellow / Red
    - action:    8-class  – foul-type classification
    - multitask: returns binary + severity + action simultaneously

Raw annotation values (from the JSON) are mapped through the functions
below.  Ambiguous / empty labels are handled explicitly.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

# ===================================================================
# Binary: Offence field → 0 / 1
# ===================================================================
#   "Offence"     → 1 (foul)
#   "No offence"  → 0 (no foul)
#   "Between"     → 1 (treated as foul – borderline cases lean foul)
#   ""            → -1 (invalid / skip)

BINARY_MAP = {
    "Offence": 1,
    "No offence": 0,
    "Between": 1,
    "": -1,
}

BINARY_CLASSES: List[str] = ["no_foul", "foul"]
BINARY_NUM_CLASSES: int = 2


def map_binary(offence: str) -> int:
    """Return 0 (no foul) or 1 (foul).  Returns -1 for invalid."""
    return BINARY_MAP.get(offence.strip(), -1)


# ===================================================================
# Severity: 5-level raw → 3-class collapsed
# ===================================================================
# Raw severity values: "1.0" .. "5.0", "" (empty = no foul / unknown)
#
# Collapsed mapping (practical for training):
#   0 – No card    (raw 1.0)
#   1 – Yellow     (raw 2.0, 3.0)
#   2 – Red        (raw 4.0, 5.0)
#   -1 – invalid   (empty / no severity)

SEVERITY_RAW_TO_IDX = {
    "1.0": 0,
    "2.0": 1,
    "3.0": 1,
    "4.0": 2,
    "5.0": 2,
    "": -1,
}

SEVERITY_CLASSES: List[str] = ["no_card", "yellow", "red"]
SEVERITY_NUM_CLASSES: int = 3


def map_severity(severity: str) -> int:
    """Return severity class index (0-2) or -1 for invalid."""
    return SEVERITY_RAW_TO_IDX.get(severity.strip(), -1)


# ===================================================================
# Action type (foul type): 9 raw → 8 usable classes
# ===================================================================
# We drop "Dont know" and "" (empty) by mapping them to -1.

ACTION_CLASSES: List[str] = [
    "Standing tackling",
    "Tackling",
    "Challenge",
    "Holding",
    "Elbowing",
    "High leg",
    "Pushing",
    "Dive",
]
ACTION_NUM_CLASSES: int = len(ACTION_CLASSES)

_ACTION_TO_IDX = {name: idx for idx, name in enumerate(ACTION_CLASSES)}


def map_action(action_class: str) -> int:
    """Return action-type class index (0-7) or -1 for invalid."""
    return _ACTION_TO_IDX.get(action_class.strip(), -1)


# ===================================================================
# Multitask helper
# ===================================================================

def map_multitask(
    offence: str,
    severity: str,
    action_class: str,
) -> Dict[str, int]:
    """Return all three label heads at once."""
    return {
        "binary_label": map_binary(offence),
        "severity_label": map_severity(severity),
        "action_label": map_action(action_class),
    }


# ===================================================================
# Label-mode dispatch
# ===================================================================

def get_labels(
    action_ann: Dict[str, Any],
    label_mode: str,
) -> Dict[str, int]:
    """Given a single action's annotation dict, return labels for the
    requested mode.

    Returns
    -------
    dict with keys that always include binary_label, severity_label,
    action_label.  Unused heads are set to -1.
    """
    offence = action_ann.get("Offence", "")
    severity = action_ann.get("Severity", "")
    action_class = action_ann.get("Action class", "")

    if label_mode == "binary":
        return {
            "binary_label": map_binary(offence),
            "severity_label": -1,
            "action_label": -1,
        }
    elif label_mode == "severity":
        return {
            "binary_label": map_binary(offence),
            "severity_label": map_severity(severity),
            "action_label": -1,
        }
    elif label_mode == "action":
        return {
            "binary_label": map_binary(offence),
            "severity_label": -1,
            "action_label": map_action(action_class),
        }
    elif label_mode == "multitask":
        return map_multitask(offence, severity, action_class)
    else:
        raise ValueError(f"Unknown label_mode: {label_mode!r}")


# ===================================================================
# Index ↔ class name look-ups
# ===================================================================

def idx_to_class(label_type: str, idx: int) -> str:
    """Look up class name from index.
    label_type: 'binary' | 'severity' | 'action'
    """
    lookup = {
        "binary": BINARY_CLASSES,
        "severity": SEVERITY_CLASSES,
        "action": ACTION_CLASSES,
    }
    classes = lookup.get(label_type)
    if classes is None:
        raise ValueError(f"Unknown label_type: {label_type!r}")
    if 0 <= idx < len(classes):
        return classes[idx]
    return "<invalid>"


def class_to_idx(label_type: str, name: str) -> int:
    """Look up index from class name."""
    lookup = {
        "binary": {c: i for i, c in enumerate(BINARY_CLASSES)},
        "severity": {c: i for i, c in enumerate(SEVERITY_CLASSES)},
        "action": _ACTION_TO_IDX,
    }
    mapping = lookup.get(label_type)
    if mapping is None:
        raise ValueError(f"Unknown label_type: {label_type!r}")
    return mapping.get(name, -1)


# ===================================================================
# Class weights (inverse-frequency) for imbalanced training
# ===================================================================

def compute_class_weights(
    label_counts: Dict[int, int],
    num_classes: int,
) -> List[float]:
    """Compute inverse-frequency weights from a {class_idx: count} dict.
    Classes with count 0 receive weight 0.
    """
    total = sum(label_counts.values())
    if total == 0:
        return [1.0] * num_classes
    weights = []
    for i in range(num_classes):
        cnt = label_counts.get(i, 0)
        weights.append(total / (num_classes * cnt) if cnt > 0 else 0.0)
    return weights
