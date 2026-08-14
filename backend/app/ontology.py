"""Ontology editing: label usage counts and rename/delete cascades over stored results."""

from __future__ import annotations

from typing import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .models import Annotation, Prediction, Project, Task

LABEL_KEYS = ("rectanglelabels", "labels", "audiolabels", "polygonlabels", "choices")

# control_type is the editor contract for a modality, not a free choice — a new project
# derives it from the modality it was created with.
CONTROL_TYPES = {
    "image": "rectanglelabels",
    "text": "labels",
    "video": "videorectangle",
    "audio": "audiolabels",
}

PALETTE = ("#7C5CFF", "#22C55E", "#F59E0B", "#EF4444", "#06B6D4", "#EC4899", "#84CC16", "#3987E5")

# Starter ontologies use names the bundled models can actually suggest, so Auto-annotate
# on a fresh project produces labels instead of an "unreachable label" diagnostic.
STARTER_LABELS = {
    "image": ["person", "car", "dog"],
    "text": ["PERSON", "ORG", "DATE"],
    "video": ["person", "car", "truck"],
    "audio": ["speech", "noise"],
}


def starter_labels(modality: str) -> list[dict]:
    return [
        {"name": name, "color": PALETTE[i % len(PALETTE)], "hotkey": str(i + 1)}
        for i, name in enumerate(STARTER_LABELS.get(modality, []))
    ]


def normalize_labels(labels: Iterable[dict]) -> list[dict]:
    """Ontology labels in stored form: trimmed, unique, `hotkey` key present only when
    set. Raises ValueError with a message fit to return as a 422 body."""
    out: list[dict] = []
    for i, lb in enumerate(labels):
        name = (lb.get("name") or "").strip()
        if not name:
            raise ValueError("label names must be non-empty")
        hotkey = (lb.get("hotkey") or "").strip()
        out.append(
            {
                "name": name,
                "color": lb.get("color") or PALETTE[i % len(PALETTE)],
                **({"hotkey": hotkey} if hotkey else {}),
            }
        )
    if not out:
        raise ValueError("an ontology needs at least one label")
    names = [lb["name"] for lb in out]
    if len(set(names)) != len(names):
        raise ValueError("label names must be unique")
    return out


def _item_labels(item: dict) -> list[str]:
    v = item.get("value", {})
    out: list[str] = []
    for key in LABEL_KEYS:
        out.extend(v.get(key) or [])
    return out


def _rewrite_item(item: dict, renames: dict[str, str], deleted: set[str]) -> dict | None:
    """Apply renames; return None if every label on the item was deleted."""
    v = dict(item.get("value", {}))
    any_left = False
    for key in LABEL_KEYS:
        if key not in v or v[key] is None:
            continue
        kept = [renames.get(lb, lb) for lb in v[key] if lb not in deleted]
        v[key] = kept
        if kept:
            any_left = True
    if not any_left and any(key in item.get("value", {}) and item["value"][key] for key in LABEL_KEYS):
        return None
    return {**item, "value": v}


def label_usage(db: Session, project: Project) -> dict[str, int]:
    """Occurrences of each ontology label across this project's annotations + predictions."""
    counts: dict[str, int] = {lb["name"]: 0 for lb in project.label_config.get("labels", [])}
    tasks = (
        db.execute(
            select(Task)
            .options(selectinload(Task.annotations), selectinload(Task.predictions))
            .where(Task.project_id == project.id)
        )
        .scalars()
        .all()
    )
    for task in tasks:
        for holder in (*task.annotations, *task.predictions):
            for item in holder.result:
                for lb in _item_labels(item):
                    if lb in counts:
                        counts[lb] += 1
    return counts


def apply_ontology(db: Session, project: Project, labels: list[dict], renames: dict[str, str]) -> dict:
    """Replace the project ontology. Renamed labels cascade into every stored result;
    labels removed from the list (and not renamed) have their result items stripped."""
    old_names = {lb["name"] for lb in project.label_config.get("labels", [])}
    new_names = {lb["name"] for lb in labels}
    renames = {old: new for old, new in renames.items() if old in old_names and old != new}
    deleted = old_names - new_names - set(renames)

    stripped = 0
    renamed = 0
    if renames or deleted:
        tasks = (
            db.execute(
                select(Task)
                .options(selectinload(Task.annotations), selectinload(Task.predictions))
                .where(Task.project_id == project.id)
            )
            .scalars()
            .all()
        )
        for task in tasks:
            for holder in (*task.annotations, *task.predictions):
                new_result = []
                changed = False
                for item in holder.result:
                    item_labels = _item_labels(item)
                    rewritten = _rewrite_item(item, renames, deleted)
                    if rewritten is None:
                        stripped += 1
                        changed = True
                        continue
                    if any(lb in renames for lb in item_labels):
                        renamed += 1
                        changed = True
                    if any(lb in deleted for lb in item_labels):
                        changed = True
                    new_result.append(rewritten)
                if changed:
                    holder.result = new_result
                    db.add(holder)

    config = dict(project.label_config)
    config["labels"] = labels
    # class_map values point detector classes at ontology labels — keep them in sync,
    # and preserve detector continuity for renamed labels (a "person" detection must
    # still land on the label now called "human")
    class_map = {det: renames.get(target, target) for det, target in (config.get("class_map") or {}).items()}
    for old, new in renames.items():
        class_map.setdefault(old, new)
    class_map = {det: target for det, target in class_map.items() if target in new_names}
    if class_map:
        config["class_map"] = class_map
    else:
        config.pop("class_map", None)
    project.label_config = config
    db.add(project)
    db.commit()
    return {"renamed_items": renamed, "stripped_items": stripped, "deleted_labels": sorted(deleted)}
