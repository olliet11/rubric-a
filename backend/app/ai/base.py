"""SuggestionProvider protocol + registry + startup warmup."""

from __future__ import annotations

import logging
import threading
from typing import Callable, NotRequired, Protocol, TypedDict, runtime_checkable

log = logging.getLogger(__name__)


class PredictionPayload(TypedDict):
    result: list[dict]
    score: float | None
    model_version: str
    # why the run produced what it did — see ontology_bridge.diagnose(). Surfaced in the
    # editor so an empty result reads as "nothing mapped" rather than "AI assist broken".
    diagnostics: NotRequired[dict]


@runtime_checkable
class SuggestionProvider(Protocol):
    name: str  # 'local' | 'llm'
    modality: str  # 'image' | 'text' | 'video' | 'audio'
    is_async: bool  # True → run via jobs runner

    def available(self) -> bool: ...

    def load(self) -> None: ...  # idempotent, lock-guarded

    def predict(
        self, task_data: dict, task_meta: dict, label_config: dict,
        progress_cb: Callable[[float], None] | None = None,
    ) -> PredictionPayload: ...


REGISTRY: dict[tuple[str, str], SuggestionProvider] = {}
_status: dict[str, str] = {}  # provider key -> loading | ready | error | disabled
_status_lock = threading.Lock()


def register(provider: SuggestionProvider) -> None:
    REGISTRY[(provider.modality, provider.name)] = provider
    key = f"{provider.modality}:{provider.name}"
    with _status_lock:
        _status[key] = "loading" if provider.available() else "disabled"


def get_provider(modality: str, name: str) -> SuggestionProvider | None:
    return REGISTRY.get((modality, name))


def model_status() -> dict[str, str]:
    with _status_lock:
        return dict(_status)


def _set_status(key: str, value: str) -> None:
    with _status_lock:
        _status[key] = value


def warmup_all() -> None:
    """Load + warm every available provider; called from a daemon thread at startup."""
    for (modality, name), provider in REGISTRY.items():
        key = f"{modality}:{name}"
        if not provider.available():
            _set_status(key, "disabled")
            continue
        try:
            provider.load()
            _set_status(key, "ready")
            log.info("provider %s ready", key)
        except Exception:  # noqa: BLE001 — a broken provider must not kill startup
            log.exception("provider %s failed to load", key)
            _set_status(key, "error")


def start_warmup_thread() -> None:
    threading.Thread(target=warmup_all, name="model-warmup", daemon=True).start()
