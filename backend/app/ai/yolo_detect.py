"""Image bounding-box suggestions via YOLO11n."""

from __future__ import annotations

import threading
import uuid
from typing import Callable

import numpy as np

from ..config import settings
from ..util import resolve_media
from .base import PredictionPayload


def _ontology_map(label_config: dict) -> dict[str, str]:
    """Map detector class name -> ontology label. Explicit class_map wins; else identity
    for detector classes whose name is already an ontology label."""
    explicit = label_config.get("class_map") or {}
    names = {lb["name"] for lb in label_config.get("labels", [])}
    return {**{n: n for n in names}, **explicit}


class YoloDetect:
    name = "local"
    modality = "image"
    is_async = False

    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        return True

    def load(self) -> None:
        with self._lock:
            if self._model is None:
                from ultralytics import YOLO

                self._model = YOLO(settings.yolo_model)
                if settings.warmup_models:
                    self._model.predict(np.zeros((64, 64, 3), dtype=np.uint8), verbose=False)

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        self.load()
        path = resolve_media(task_data["image"])
        res = self._model.predict(str(path), conf=0.3, verbose=False)[0]
        width, height = res.orig_shape[1], res.orig_shape[0]
        mapping = _ontology_map(label_config)

        items: list[dict] = []
        scores: list[float] = []
        for box in res.boxes:
            cls_name = res.names[int(box.cls)]
            label = mapping.get(cls_name)
            if label is None:
                continue
            x1, y1, x2, y2 = (float(v) for v in box.xyxy[0])
            conf = float(box.conf)
            items.append(
                {
                    "id": uuid.uuid4().hex[:10],
                    "type": "rectanglelabels",
                    "from_name": "label",
                    "to_name": "image",
                    "score": round(conf, 3),
                    "original_width": width,
                    "original_height": height,
                    "value": {
                        "x": 100.0 * x1 / width,
                        "y": 100.0 * y1 / height,
                        "width": 100.0 * (x2 - x1) / width,
                        "height": 100.0 * (y2 - y1) / height,
                        "rotation": 0,
                        "rectanglelabels": [label],
                    },
                }
            )
            scores.append(conf)
        return {
            "result": items,
            "score": round(sum(scores) / len(scores), 3) if scores else None,
            "model_version": settings.yolo_model.replace(".pt", ""),
        }


provider = YoloDetect()
