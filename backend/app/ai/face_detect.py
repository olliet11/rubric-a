"""Face detection via OpenCV YuNet, plus the IoU tracker that turns its per-frame
boxes into video tracks.

Not a registry provider: the COCO detectors own the `image`/`video` slots, and this
fills in the one thing they structurally cannot do — COCO has no face class, so a
`face` ontology label was unsatisfiable no matter how the mapping was written.
"""

from __future__ import annotations

import logging
import threading
import urllib.request
from pathlib import Path

import cv2
import numpy as np

from ..config import settings

log = logging.getLogger(__name__)

Box = tuple[float, float, float, float]  # x1, y1, x2, y2 in pixels


class FaceDetect:
    def __init__(self) -> None:
        self._model = None
        self._input_size: tuple[int, int] | None = None
        self._error = ""
        self._lock = threading.Lock()

    def available(self) -> bool:
        return hasattr(cv2, "FaceDetectorYN")

    @property
    def error(self) -> str:
        return self._error

    def status(self) -> str:
        """loading | ready | error | disabled — same vocabulary as the provider registry."""
        if self._model is not None:
            return "ready"
        if self._error:
            return "error"
        return "loading" if self.available() else "disabled"

    def _weights(self) -> Path:
        path = settings.models_dir / Path(settings.face_model_url).name
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".part")
            log.info("fetching face model -> %s", path)
            urllib.request.urlretrieve(settings.face_model_url, tmp)  # noqa: S310 — pinned config URL
            tmp.replace(path)  # atomic: two warmups must not read a half-written file
        return path

    def load(self) -> None:
        with self._lock:
            if self._model is None:
                self._model = cv2.FaceDetectorYN.create(
                    str(self._weights()), "", (320, 320),
                    score_threshold=settings.face_conf, nms_threshold=0.3, top_k=500,
                )
                self._input_size = (320, 320)

    def ensure(self) -> bool:
        """Load on demand; on failure record why and stay failed (the download must not
        be retried once per frame). Returns True when detect() is usable."""
        if self._model is not None:
            return True
        if self._error or not self.available():
            self._error = self._error or "opencv build has no FaceDetectorYN"
            return False
        try:
            self.load()
            return True
        except Exception as exc:  # noqa: BLE001 — a missing face model must not fail the whole run
            log.exception("face model unavailable")
            self._error = str(exc) or exc.__class__.__name__
            return False

    def detect(self, frame: np.ndarray) -> list[tuple[Box, float]]:
        """-> [((x1, y1, x2, y2), confidence)] in pixel coords."""
        h, w = frame.shape[:2]
        with self._lock:  # detect() mutates model state (input size), so serialize it
            if self._input_size != (w, h):
                self._model.setInputSize((w, h))
                self._input_size = (w, h)
            _, faces = self._model.detect(frame)
        out: list[tuple[Box, float]] = []
        for f in faces if faces is not None else []:
            x, y, bw, bh = (float(v) for v in f[:4])
            box = (max(x, 0.0), max(y, 0.0), min(x + bw, float(w)), min(y + bh, float(h)))
            if box[2] - box[0] < 2 or box[3] - box[1] < 2:
                continue
            out.append((box, min(max(float(f[-1]), 0.0), 1.0)))
        return out


def iou(a: Box, b: Box) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    if inter <= 0:
        return 0.0
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    return inter / (area_a + area_b - inter)


class IouTracker:
    """Greedy IoU association. YuNet emits boxes with no identity, but a videorectangle
    track needs one id per face across frames."""

    # max_gap ≈ 0.6 s at 24 fps: long enough to bridge a blink/occlusion drop-out, which
    # otherwise splits one face into two tracks that overlap in the timeline
    def __init__(self, iou_min: float = 0.3, max_gap: int = 15) -> None:
        self.iou_min = iou_min
        self.max_gap = max_gap
        self._next_id = 0
        self._active: dict[int, tuple[int, Box]] = {}  # id -> (last frame seen, box)

    def update(self, frame_i: int, boxes: list[Box]) -> list[int]:
        """-> a track id per input box, in the same order."""
        self._active = {
            tid: state for tid, state in self._active.items() if frame_i - state[0] <= self.max_gap
        }
        candidates = sorted(
            (
                (iou(box, state[1]), bi, tid)
                for bi, box in enumerate(boxes)
                for tid, state in self._active.items()
            ),
            key=lambda c: -c[0],
        )
        taken_box: set[int] = set()
        taken_track: set[int] = set()
        assigned: dict[int, int] = {}
        for score, bi, tid in candidates:
            if score < self.iou_min or bi in taken_box or tid in taken_track:
                continue
            taken_box.add(bi)
            taken_track.add(tid)
            assigned[bi] = tid

        ids: list[int] = []
        for bi, box in enumerate(boxes):
            tid = assigned.get(bi)
            if tid is None:
                tid = self._next_id
                self._next_id += 1
            self._active[tid] = (frame_i, box)
            ids.append(tid)
        return ids


detector = FaceDetect()
