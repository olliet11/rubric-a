"""Interactive click-to-segment via MobileSAM. Not a batch provider — the router
calls segment() directly; results are ephemeral until the annotator accepts them."""

from __future__ import annotations

import threading
import uuid

import cv2
import numpy as np

from ..config import settings
from ..util import resolve_media


class SamClick:
    name = "sam"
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
                from ultralytics import SAM

                self._model = SAM(settings.sam_model)
                if settings.warmup_models:
                    self._model.predict(
                        np.zeros((64, 64, 3), dtype=np.uint8), points=[[32, 32]], labels=[1], verbose=False
                    )

    def predict(self, *args, **kwargs):  # pragma: no cover - registry compatibility only
        raise NotImplementedError("SAM is interactive; use segment()")

    def segment(self, image_url: str, points_pct: list[dict], label: str) -> dict | None:
        """points_pct: [{x, y, positive}] in percent coords. Returns a polygon result item."""
        self.load()
        path = resolve_media(image_url)
        img = cv2.imread(str(path))
        if img is None:
            raise FileNotFoundError(path)
        h, w = img.shape[:2]
        pts = [[p["x"] / 100.0 * w, p["y"] / 100.0 * h] for p in points_pct]
        labels = [1 if p.get("positive", True) else 0 for p in points_pct]
        res = self._model.predict(str(path), points=pts, labels=labels, verbose=False)[0]
        if res.masks is None or not len(res.masks.xy):
            return None
        poly = max(res.masks.xy, key=lambda a: cv2.contourArea(a.astype(np.float32)))
        eps = 0.005 * float(np.hypot(w, h))
        approx = cv2.approxPolyDP(poly.astype(np.float32), eps, True).reshape(-1, 2)
        if len(approx) < 3:
            return None
        return {
            "id": uuid.uuid4().hex[:10],
            "type": "polygonlabels",
            "from_name": "label",
            "to_name": "image",
            "original_width": w,
            "original_height": h,
            "value": {
                "points": [[float(100.0 * x / w), float(100.0 * y / h)] for x, y in approx],
                "polygonlabels": [label],
            },
        }


provider = SamClick()
