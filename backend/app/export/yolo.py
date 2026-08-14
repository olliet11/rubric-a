"""YOLO export: normalized cx cy w h txt per image, zipped with classes + dataset.yaml."""

import io
import zipfile

from ..models import Project, Task
from .select import export_annotation


def to_yolo_zip(project: Project, tasks: list[Task], include: str = "approved") -> bytes:
    labels = [lb["name"] for lb in project.label_config.get("labels", [])]
    class_ids = {name: i for i, name in enumerate(labels)}
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("classes.txt", "\n".join(labels) + "\n")
        zf.writestr(
            "dataset.yaml",
            "path: .\ntrain: images\nval: images\nnames:\n"
            + "\n".join(f"  {i}: {n}" for i, n in enumerate(labels))
            + "\n",
        )
        for task in tasks:
            ann = export_annotation(task, include)
            if ann is None:
                continue
            stem = (task.data.get("image") or f"task_{task.id}").split("/")[-1].rsplit(".", 1)[0]
            lines = []
            for item in ann.result:
                if item.get("type") != "rectanglelabels":
                    continue
                v = item["value"]
                label = (v.get("rectanglelabels") or [None])[0]
                if label not in class_ids:
                    continue
                cx = (v["x"] + v["width"] / 2) / 100
                cy = (v["y"] + v["height"] / 2) / 100
                w = v["width"] / 100
                h = v["height"] / 100
                lines.append(f"{class_ids[label]} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}")
            zf.writestr(f"labels/{stem}.txt", "\n".join(lines) + ("\n" if lines else ""))
    return buf.getvalue()
