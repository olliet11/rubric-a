"""AI suggestion providers: register everything into the registry."""

from . import base, face_detect, litellm_provider, sam_click, spacy_ner, whisper_asr, yolo_detect, yolo_track
from .base import REGISTRY, get_provider, register, start_warmup_thread

register(yolo_detect.provider)
register(sam_click.provider)
register(yolo_track.provider)
register(whisper_asr.provider)
register(spacy_ner.provider)
register(litellm_provider.text_provider)
register(litellm_provider.image_provider)

sam = sam_click.provider


def model_status() -> dict[str, str]:
    """Registry statuses, plus the face model — a sub-component of the image/video
    providers rather than a provider of its own, but worth surfacing on /health since
    it is what fills `face` ontology labels."""
    return {**base.model_status(), "face:yunet": face_detect.detector.status()}


__all__ = ["REGISTRY", "get_provider", "model_status", "register", "start_warmup_thread", "sam"]
