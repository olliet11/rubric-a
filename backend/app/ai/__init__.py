"""AI suggestion providers: register everything into the registry."""

from . import litellm_provider, sam_click, spacy_ner, whisper_asr, yolo_detect, yolo_track
from .base import REGISTRY, get_provider, model_status, register, start_warmup_thread

register(yolo_detect.provider)
register(sam_click.provider)
register(yolo_track.provider)
register(whisper_asr.provider)
register(spacy_ner.provider)
register(litellm_provider.text_provider)
register(litellm_provider.image_provider)

sam = sam_click.provider

__all__ = ["REGISTRY", "get_provider", "model_status", "register", "start_warmup_thread", "sam"]
