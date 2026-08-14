"""Audio transcription via faster-whisper → audiolabels segments with text."""

from __future__ import annotations

import threading
import uuid
from typing import Callable

from ..config import settings
from ..util import resolve_media
from .base import PredictionPayload


class WhisperAsr:
    name = "local"
    modality = "audio"
    is_async = True

    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        return True

    def load(self) -> None:
        with self._lock:
            if self._model is None:
                from faster_whisper import WhisperModel

                self._model = WhisperModel(settings.whisper_model, device="cpu", compute_type="int8")

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        self.load()
        path = resolve_media(task_data["audio"])
        duration = float(task_meta.get("duration") or 0.0)
        segments, info = self._model.transcribe(str(path), vad_filter=True)

        default_label = (label_config.get("labels") or [{"name": "speech"}])[0]["name"]
        items: list[dict] = []
        probs: list[float] = []
        total = duration or getattr(info, "duration", 0.0) or 1.0
        for seg in segments:
            prob = float(getattr(seg, "avg_logprob", 0.0))
            score = round(min(1.0, max(0.0, 1.0 + prob / 5.0)), 3)  # squash logprob to 0..1
            items.append(
                {
                    "id": uuid.uuid4().hex[:10],
                    "type": "audiolabels",
                    "from_name": "label",
                    "to_name": "audio",
                    "score": score,
                    "value": {
                        "start": round(seg.start, 3),
                        "end": round(seg.end, 3),
                        "audiolabels": [default_label],
                        "text": seg.text.strip(),
                    },
                }
            )
            probs.append(score)
            if progress_cb:
                progress_cb(min(seg.end / total, 0.99))
        return {
            "result": items,
            "score": round(sum(probs) / len(probs), 3) if probs else None,
            "model_version": f"faster-whisper-{settings.whisper_model}-int8",
        }


provider = WhisperAsr()
