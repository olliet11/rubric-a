"""Video object tracking via YOLO + ByteTrack → keyframed videorectangle tracks."""

from __future__ import annotations

import threading
import uuid
from collections import defaultdict
from typing import Callable

from ..config import settings
from ..util import resolve_media
from .base import PredictionPayload
from .yolo_detect import _ontology_map

KEYFRAME_EVERY = 5


class YoloTrack:
    name = "local"
    modality = "video"
    is_async = True

    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        return True

    def load(self) -> None:
        with self._lock:
            if self._model is None:
                from ultralytics import YOLO

                # Separate instance from the detect provider: tracker state is per-model.
                self._model = YOLO(settings.yolo_model)

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        self.load()
        path = resolve_media(task_data["video"])
        frame_count = int(task_meta.get("frame_count") or 1)
        width = task_meta.get("width")
        height = task_meta.get("height")
        mapping = _ontology_map(label_config)

        # track_id -> {label, confs, boxes: {frame: (x,y,w,h) percent}}
        tracks: dict[int, dict] = defaultdict(lambda: {"label": None, "confs": [], "boxes": {}})

        results = self._model.track(
            str(path), tracker="bytetrack.yaml", persist=True, stream=True,
            imgsz=480, conf=0.3, verbose=False,
        )
        for frame_i, res in enumerate(results):
            if width is None:
                height, width = res.orig_shape
            for box in res.boxes:
                if box.id is None:
                    continue
                cls_name = res.names[int(box.cls)]
                label = mapping.get(cls_name)
                if label is None:
                    continue
                tid = int(box.id)
                x1, y1, x2, y2 = (float(v) for v in box.xyxy[0])
                t = tracks[tid]
                t["label"] = t["label"] or label
                t["confs"].append(float(box.conf))
                t["boxes"][frame_i] = (
                    100.0 * x1 / width,
                    100.0 * y1 / height,
                    100.0 * (x2 - x1) / width,
                    100.0 * (y2 - y1) / height,
                )
            if progress_cb and frame_i % 10 == 0:
                progress_cb(min(frame_i / max(frame_count, 1), 0.99))

        items: list[dict] = []
        all_confs: list[float] = []
        for t in tracks.values():
            frames = sorted(t["boxes"])
            if len(frames) < 3:  # drop flicker tracks
                continue
            keyframes = [f for i, f in enumerate(frames) if i == 0 or i == len(frames) - 1 or i % KEYFRAME_EVERY == 0]
            sequences = []
            for f in keyframes:
                x, y, bw, bh = t["boxes"][f]
                sequences.append(
                    {"frame": f, "x": x, "y": y, "width": bw, "height": bh, "enabled": True}
                )
            last = frames[-1]
            if last + 1 < frame_count:  # track leaves the frame before the clip ends
                x, y, bw, bh = t["boxes"][last]
                sequences.append({"frame": last + 1, "x": x, "y": y, "width": bw, "height": bh, "enabled": False})
            conf = sum(t["confs"]) / len(t["confs"])
            all_confs.append(conf)
            items.append(
                {
                    "id": uuid.uuid4().hex[:10],
                    "type": "videorectangle",
                    "from_name": "label",
                    "to_name": "video",
                    "score": round(conf, 3),
                    "value": {
                        "labels": [t["label"]],
                        "framesCount": frame_count,
                        "sequences": sequences,
                    },
                }
            )
        return {
            "result": items,
            "score": round(sum(all_confs) / len(all_confs), 3) if all_confs else None,
            "model_version": f"{settings.yolo_model.replace('.pt', '')}+bytetrack",
        }


provider = YoloTrack()
