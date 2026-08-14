"""Bridge a project's ontology onto the classes a detector can actually emit.

Without this, the mapping was strict identity: an ontology label only ever got filled
if it was spelled exactly like a COCO class. Two ways that silently produced zero
suggestions — a label the detector spells differently ("pedestrian" vs "person"), and
a label no COCO detector has at all ("face"). Resolving the mapping up front lets a
provider fill what a specialist model covers and *report* what nothing can cover,
instead of dropping every detection on the floor.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from typing import Iterable

# ontology names annotators actually type -> the COCO class that covers them
SYNONYMS: dict[str, tuple[str, ...]] = {
    "person": ("pedestrian", "pedestrians", "people", "human", "humans", "man", "woman", "child"),
    "car": ("cars", "vehicle", "vehicles", "automobile", "sedan"),
    "truck": ("trucks", "van", "lorry", "pickup"),
    "bus": ("buses", "busses", "coach", "minibus"),
    "motorcycle": ("motorbike", "motorbikes", "moped", "scooter"),
    "bicycle": ("bike", "bikes", "cyclist"),
    "traffic light": ("trafficlight", "traffic_light", "stoplight"),
}

_ALIAS_TO_CLASS = {alias: cls for cls, aliases in SYNONYMS.items() for alias in aliases}

# ontology names served by the dedicated face detector rather than by COCO
FACE_ALIASES = ("face", "faces", "head", "heads")


@dataclass
class Bridge:
    to_label: dict[str, str] = field(default_factory=dict)  # detector class -> ontology label
    face_label: str = ""  # the ontology label the face model fills, if any
    unreachable: list[str] = field(default_factory=list)  # labels no available model emits

    @property
    def wants_faces(self) -> bool:
        return bool(self.face_label)


def build(
    label_config: dict,
    detector_classes: Iterable[str],
    *,
    faces_available: bool = False,
) -> Bridge:
    """Resolve ontology labels against `detector_classes` (case-insensitive), the
    synonym table, and the face detector. An explicit `class_map` always wins."""
    labels = [lb["name"] for lb in label_config.get("labels", []) if lb.get("name")]
    by_lower = {c.lower(): c for c in detector_classes}

    to_label: dict[str, str] = {}
    face_label = ""
    for name in labels:
        key = name.strip().lower()
        detector_class = by_lower.get(key) or by_lower.get(_ALIAS_TO_CLASS.get(key, ""))
        if detector_class is not None:
            to_label[detector_class] = name
        elif key in FACE_ALIASES and faces_available and not face_label:
            face_label = name  # one face model, one label — a second alias stays unreachable

    # class_map is the operator's manual override: any detector class -> any own label
    valid = set(labels)
    for detector_class, name in (label_config.get("class_map") or {}).items():
        if name in valid:
            to_label[detector_class] = name

    reached = set(to_label.values()) | ({face_label} if face_label else set())
    return Bridge(
        to_label=to_label,
        face_label=face_label,
        unreachable=[n for n in labels if n not in reached],
    )


def diagnose(bridge: Bridge, detected: Counter[str], emitted: int, *, face_error: str = "") -> dict:
    """Explain the outcome of a run — above all an empty one, which is otherwise
    indistinguishable in the UI from 'AI assist is broken'."""
    served = set(bridge.to_label) | ({bridge.face_label} if bridge.face_label else set())
    unmapped = [c for c in detected if c not in served]
    notes: list[str] = []
    if emitted == 0 and not detected:
        notes.append("The model found nothing in this media.")
    elif emitted == 0 and unmapped:
        mapped = sorted(set(bridge.to_label.values()) | ({bridge.face_label} if bridge.face_label else set()))
        notes.append(
            f"The model detected {_join(unmapped, detected)} — none of it maps to this "
            f"ontology ({', '.join(mapped) or 'no label maps to any model class'}). "
            "Rename a label to match, or add a class_map entry."
        )
    elif unmapped:
        notes.append(f"Ignored unmapped detections: {_join(unmapped, detected)}.")
    if bridge.unreachable:
        notes.append(f"No available model can suggest: {', '.join(bridge.unreachable)}.")
    if face_error:
        notes.append(f"Face model unavailable ({face_error}); face labels were skipped.")
    return {
        "detected_classes": dict(detected.most_common(8)),
        "unmapped_classes": unmapped,
        "unreachable_labels": bridge.unreachable,
        "emitted": emitted,
        "notes": notes,
    }


def _join(classes: list[str], detected: Counter[str], limit: int = 4) -> str:
    head = sorted(classes, key=lambda c: -detected[c])[:limit]
    text = ", ".join(f"{c} ×{detected[c]}" for c in head)
    extra = len(classes) - len(head)
    return f"{text} +{extra} more" if extra > 0 else text
