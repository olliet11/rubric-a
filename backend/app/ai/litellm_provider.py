"""Provider-agnostic LLM suggestions via LiteLLM.

Configured by the RUBRIC_LITELLM_MODEL env var (any LiteLLM model string, e.g.
"anthropic/claude-sonnet-5", "gpt-4o-mini", "bedrock/..."), with the provider's
own API-key env vars. Text: NER spans — the LLM returns quoted surface strings,
never trusted for offsets; we re-locate each quote in the source text server-side.
Image: open-vocabulary whole-image labels (choices), not box geometry.
"""

from __future__ import annotations

import base64
import json
import mimetypes
import re
import uuid
from typing import Callable

from ..config import settings
from ..util import resolve_media
from .base import PredictionPayload


def _model() -> str:
    return settings.litellm_model


def _completion(messages: list[dict]) -> str:
    import litellm

    resp = litellm.completion(model=_model(), messages=messages, timeout=60)
    return resp.choices[0].message.content or ""


def _extract_json(text: str):
    fence = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if fence:
        text = fence.group(1)
    start = min((i for i in (text.find("["), text.find("{")) if i >= 0), default=-1)
    if start < 0:
        raise ValueError("no JSON in LLM response")
    return json.loads(text[start:])


class LiteLLMText:
    name = "llm"
    modality = "text"
    is_async = True  # network latency → job

    def available(self) -> bool:
        return bool(_model())

    def load(self) -> None:
        return None  # nothing to preload

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        text = task_data["text"]
        labels = [lb["name"] for lb in label_config.get("labels", [])]
        prompt = (
            "Extract entity spans from the text below. Allowed labels: "
            + ", ".join(labels)
            + '. Respond with ONLY a JSON array like [{"quote": "<exact substring copied verbatim '
            'from the text>", "label": "<one allowed label>"}]. Copy quotes exactly, '
            "including case and punctuation. No other keys, no commentary.\n\nTEXT:\n" + text
        )
        raw = _completion([{"role": "user", "content": prompt}])
        spans = _extract_json(raw)

        items: list[dict] = []
        claimed: list[tuple[int, int]] = []
        for span in spans:
            quote, label = span.get("quote", ""), span.get("label", "")
            if not quote or label not in labels:
                continue
            # Never trust LLM offsets: locate the quote ourselves, first unclaimed occurrence.
            start = 0
            while True:
                idx = text.find(quote, start)
                if idx < 0:
                    break
                end = idx + len(quote)
                if not any(idx < ce and cs < end for cs, ce in claimed):
                    claimed.append((idx, end))
                    items.append(
                        {
                            "id": uuid.uuid4().hex[:10],
                            "type": "labels",
                            "from_name": "label",
                            "to_name": "text",
                            "score": 0.9,
                            "value": {"start": idx, "end": end, "text": quote, "labels": [label]},
                        }
                    )
                    break
                start = idx + 1
        return {"result": items, "score": 0.9 if items else None, "model_version": f"litellm:{_model()}"}


class LiteLLMImage:
    name = "llm"
    modality = "image"
    is_async = True

    def available(self) -> bool:
        return bool(_model())

    def load(self) -> None:
        return None

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload:
        path = resolve_media(task_data["image"])
        mime = mimetypes.guess_type(path.name)[0] or "image/jpeg"
        b64 = base64.b64encode(path.read_bytes()).decode()
        labels = [lb["name"] for lb in label_config.get("labels", [])]
        prompt = (
            "Which of these labels are visible in the image: "
            + ", ".join(labels)
            + '? Respond with ONLY a JSON array like [{"label": "<label>", "confidence": 0.0-1.0}].'
        )
        raw = _completion(
            [
                {
                    "role": "user",
                    "content": [
                        {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                        {"type": "text", "text": prompt},
                    ],
                }
            ]
        )
        found = _extract_json(raw)
        items = []
        scores = []
        for f in found:
            if f.get("label") not in labels:
                continue
            conf = float(f.get("confidence", 0.8))
            items.append(
                {
                    "id": uuid.uuid4().hex[:10],
                    "type": "choices",
                    "from_name": "tags",
                    "to_name": "image",
                    "score": round(conf, 3),
                    "value": {"choices": [f["label"]]},
                }
            )
            scores.append(conf)
        return {
            "result": items,
            "score": round(sum(scores) / len(scores), 3) if scores else None,
            "model_version": f"litellm:{_model()}",
        }


text_provider = LiteLLMText()
image_provider = LiteLLMImage()
