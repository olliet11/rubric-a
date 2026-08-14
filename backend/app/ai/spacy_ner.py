"""Text NER span suggestions via spaCy."""

from __future__ import annotations

import threading
import uuid
from typing import Callable

from ..config import settings
from .base import PredictionPayload


class SpacyNer:
    name = "local"
    modality = "text"
    is_async = False

    def __init__(self) -> None:
        self._nlp = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        return True

    def load(self) -> None:
        with self._lock:
            if self._nlp is None:
                import spacy

                try:
                    self._nlp = spacy.load(settings.spacy_model)
                except OSError:
                    from spacy.cli import download

                    download(settings.spacy_model)
                    self._nlp = spacy.load(settings.spacy_model)

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        self.load()
        text = task_data["text"]
        ontology = {lb["name"] for lb in label_config.get("labels", [])}
        mapping = {**{n: n for n in ontology}, **(label_config.get("class_map") or {})}

        items: list[dict] = []
        for ent in self._nlp(text).ents:
            label = mapping.get(ent.label_)
            if label is None:
                continue
            items.append(
                {
                    "id": uuid.uuid4().hex[:10],
                    "type": "labels",
                    "from_name": "label",
                    "to_name": "text",
                    "score": 0.85,  # spaCy sm pipeline has no per-entity confidence
                    "value": {
                        "start": ent.start_char,
                        "end": ent.end_char,
                        "text": ent.text,
                        "labels": [label],
                    },
                }
            )
        return {
            "result": items,
            "score": 0.85 if items else None,
            "model_version": f"spacy-{settings.spacy_model}",
        }


provider = SpacyNer()
