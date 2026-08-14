"""Image bounding-box suggestions via YOLO11n (+ YuNet for `face` labels)."""

from __future__ import annotations

import threading
import uuid
from collections import Counter
from typing import Callable

import numpy as np

from ..config import settings
from ..util import resolve_media
from . import ontology_bridge
from .base import PredictionPayload
from .face_detect import detector as face_detector


def _box_item(label: str, xyxy, conf: float, width: int, height: int) -> dict:
    x1, y1, x2, y2 = xyxy
    return {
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
        face_detector.ensure()  # best-effort; a failure only disables face labels

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        self.load()
        path = resolve_media(task_data["image"])
        res = self._model.predict(str(path), conf=0.3, verbose=False)[0]
        width, height = res.orig_shape[1], res.orig_shape[0]
        bridge = ontology_bridge.build(
            label_config, res.names.values(), faces_available=face_detector.available()
        )
        detected: Counter[str] = Counter()

        items: list[dict] = []
        scores: list[float] = []
        for box in res.boxes:
            cls_name = res.names[int(box.cls)]
            detected[cls_name] += 1
            label = bridge.to_label.get(cls_name)
            if label is None:
                continue
            conf = float(box.conf)
            items.append(_box_item(label, (float(v) for v in box.xyxy[0]), conf, width, height))
            scores.append(conf)

        use_faces = bridge.wants_faces and face_detector.ensure()
        if use_faces and res.orig_img is not None:
            faces = face_detector.detect(res.orig_img)
            detected[bridge.face_label] += len(faces)
            for box, conf in faces:
                items.append(_box_item(bridge.face_label, box, conf, width, height))
                scores.append(conf)

        model_version = settings.yolo_model.replace(".pt", "")
        return {
            "result": items,
            "score": round(sum(scores) / len(scores), 3) if scores else None,
            "model_version": f"{model_version}+yunet" if use_faces else model_version,
            "diagnostics": ontology_bridge.diagnose(
                bridge, detected, len(items),
                face_error=face_detector.error if bridge.wants_faces and not use_faces else "",
            ),
        }


provider = YoloDetect()
