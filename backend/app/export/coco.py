"""COCO export: percent coords -> pixel xywh using stored original dimensions."""

from datetime import datetime, timezone

from ..models import Project, Task
from .select import export_annotation


def to_coco(project: Project, tasks: list[Task], include: str = "approved") -> dict:
    categories = [
        {"id": i + 1, "name": lb["name"], "supercategory": ""}
        for i, lb in enumerate(project.label_config.get("labels", []))
    ]
    cat_ids = {c["name"]: c["id"] for c in categories}
    images, annotations = [], []
    ann_id = 1
    for task in tasks:
        ann = export_annotation(task, include)
        if ann is None:
            continue
        w = task.meta.get("original_width") or task.meta.get("width") or 0
        h = task.meta.get("original_height") or task.meta.get("height") or 0
        images.append(
            {
                "id": task.id,
                "file_name": (task.data.get("image") or "").split("/")[-1],
                "width": w,
                "height": h,
            }
        )
        for item in ann.result:
            v = item.get("value", {})
            if item.get("type") == "rectanglelabels":
                label = (v.get("rectanglelabels") or [None])[0]
                if label not in cat_ids or not w:
                    continue
                x, y = v["x"] / 100 * w, v["y"] / 100 * h
                bw, bh = v["width"] / 100 * w, v["height"] / 100 * h
                annotations.append(
                    {
                        "id": ann_id,
                        "image_id": task.id,
                        "category_id": cat_ids[label],
                        "bbox": [round(x, 2), round(y, 2), round(bw, 2), round(bh, 2)],
                        "area": round(bw * bh, 2),
                        "iscrowd": 0,
                        "segmentation": [],
                    }
                )
                ann_id += 1
            elif item.get("type") == "polygonlabels":
                label = (v.get("polygonlabels") or [None])[0]
                if label not in cat_ids or not w:
                    continue
                pts = [(px / 100 * w, py / 100 * h) for px, py in v.get("points", [])]
                if len(pts) < 3:
                    continue
                xs, ys = [p[0] for p in pts], [p[1] for p in pts]
                seg = [round(c, 2) for pt in pts for c in pt]
                annotations.append(
                    {
                        "id": ann_id,
                        "image_id": task.id,
                        "category_id": cat_ids[label],
                        "bbox": [round(min(xs), 2), round(min(ys), 2), round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2)],
                        "area": round((max(xs) - min(xs)) * (max(ys) - min(ys)), 2),
                        "iscrowd": 0,
                        "segmentation": [seg],
                    }
                )
                ann_id += 1
    return {
        "info": {
            "description": f"Rubric A export — {project.name}",
            "date_created": datetime.now(timezone.utc).isoformat(),
        },
        "images": images,
        "annotations": annotations,
        "categories": categories,
    }
