"""Metadata probes for media files; shared by the seed script and uploads."""

from pathlib import Path


def probe_image(path: Path) -> dict:
    from PIL import Image

    with Image.open(path) as im:
        return {"original_width": im.width, "original_height": im.height}


def probe_video(path: Path) -> dict:
    import cv2

    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    cap.release()
    return {"fps": round(fps, 3), "frame_count": frames, "duration": round(frames / fps, 3) if fps else 0,
            "width": w, "height": h, "original_width": w, "original_height": h}


def probe_audio(path: Path) -> dict:
    import soundfile as sf

    info = sf.info(str(path))
    return {"duration": round(info.frames / info.samplerate, 3)}
