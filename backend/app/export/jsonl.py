"""JSONL export for text/audio/video: one task per line."""

import json

from ..models import Task
from .select import export_annotation


def to_jsonl(tasks: list[Task], include: str = "approved") -> str:
    lines = []
    for task in tasks:
        ann = export_annotation(task, include)
        if ann is None:
            continue
        row: dict = {"task_id": task.id, **task.data}
        spans, segments, tracks = [], [], []
        for item in ann.result:
            v = item.get("value", {})
            t = item.get("type")
            if t == "labels":
                spans.append([v.get("start"), v.get("end"), (v.get("labels") or [None])[0]])
            elif t == "audiolabels":
                segments.append(
                    {"start": v.get("start"), "end": v.get("end"),
                     "label": (v.get("audiolabels") or [None])[0], "text": v.get("text", "")}
                )
            elif t == "videorectangle":
                tracks.append({"label": (v.get("labels") or [None])[0], "sequences": v.get("sequences", [])})
        if spans:
            row["label"] = spans
        if segments:
            row["segments"] = segments
        if tracks:
            row["tracks"] = tracks
        lines.append(json.dumps(row, ensure_ascii=False))
    return "\n".join(lines) + ("\n" if lines else "")
