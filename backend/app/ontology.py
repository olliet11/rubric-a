"""Ontology editing: label usage counts and rename/delete cascades over stored results."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .models import Annotation, Prediction, Project, Task

LABEL_KEYS = ("rectanglelabels", "labels", "audiolabels", "polygonlabels", "choices")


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
