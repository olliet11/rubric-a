"""Small shared helpers."""

from pathlib import Path

from .config import settings


def resolve_media(url_or_path: str) -> Path:
    """Map a task data URL like /media/images/x.jpg to an absolute path under MEDIA_ROOT."""
    p = url_or_path
    if p.startswith("/media/"):
        p = p[len("/media/") :]
    return settings.media_root / p


def short_id(prefix: str, n: int) -> str:
    return f"{prefix}{n}"
