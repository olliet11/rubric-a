"""Direct task creation: file uploads and pasted text."""

import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..media_probe import probe_audio, probe_image, probe_video
from ..models import Project, Task
from ..schemas import TaskSummary

router = APIRouter(prefix="/api", tags=["uploads"])

ALLOWED = {
    "image": {".jpg", ".jpeg", ".png", ".webp", ".bmp"},
    "video": {".mp4", ".mov", ".webm", ".mkv"},
    "audio": {".wav", ".mp3", ".m4a", ".flac", ".ogg"},
    "text": {".txt", ".md"},
}
SUBDIR = {"image": "images", "video": "video", "audio": "audio"}
PROBES = {"image": probe_image, "video": probe_video, "audio": probe_audio}
MAX_BYTES = 200 * 1024 * 1024


def _safe_name(filename: str) -> str:
    stem = Path(filename).stem
    ext = Path(filename).suffix.lower()
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", stem)[:60] or "upload"
    return f"{clean}-{uuid.uuid4().hex[:8]}{ext}"


@router.post("/projects/{project_id}/tasks/upload", status_code=201)
async def upload_tasks(project_id: int, files: list[UploadFile] = File(...), db: Session = Depends(get_db)):
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404)
    allowed = ALLOWED[project.modality]
    created: list[TaskSummary] = []
    errors: list[dict] = []

    for f in files:
        ext = Path(f.filename or "").suffix.lower()
        if ext not in allowed:
            errors.append({"file": f.filename, "error": f"unsupported type for a {project.modality} project "
                                                        f"(allowed: {', '.join(sorted(allowed))})"})
            continue
        blob = await f.read()
        if len(blob) > MAX_BYTES:
            errors.append({"file": f.filename, "error": "file exceeds 200 MB"})
            continue

        if project.modality == "text":
            text = blob.decode("utf-8", errors="replace").strip()
            if not text:
                errors.append({"file": f.filename, "error": "empty file"})
                continue
            task = Task(project_id=project.id, data={"text": text}, meta={"filename": f.filename})
            db.add(task)
            db.flush()
            created.append(TaskSummary.model_validate(task))
            continue

        subdir = SUBDIR[project.modality]
        dest_dir = settings.media_root / subdir
        dest_dir.mkdir(parents=True, exist_ok=True)
        name = _safe_name(f.filename or "upload")
        dest = dest_dir / name
        dest.write_bytes(blob)
        try:
            meta = PROBES[project.modality](dest)
            if project.modality == "video" and not meta.get("frame_count"):
                raise ValueError("could not decode video")
        except Exception as exc:  # noqa: BLE001 — bad media must not 500 the batch
            dest.unlink(missing_ok=True)
            errors.append({"file": f.filename, "error": f"could not read file: {exc}"})
            continue
        task = Task(project_id=project.id, data={project.modality: f"/media/{subdir}/{name}"}, meta=meta)
        db.add(task)
        db.flush()
        created.append(TaskSummary.model_validate(task))

    db.commit()
    if not created and errors:
        raise HTTPException(422, "; ".join(f"{e['file']}: {e['error']}" for e in errors))
    return {"created": [t.model_dump() for t in created], "errors": errors}


class PastedTextIn(BaseModel):
    text: str


@router.post("/projects/{project_id}/tasks/text", status_code=201)
def paste_text_tasks(project_id: int, body: PastedTextIn, db: Session = Depends(get_db)):
    """One task per blank-line-separated paragraph."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404)
    if project.modality != "text":
        raise HTTPException(422, "pasted text is only supported on text projects")
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", body.text) if p.strip()]
    if not paragraphs:
        raise HTTPException(422, "no text provided")
    created = []
    for p in paragraphs:
        task = Task(project_id=project.id, data={"text": p}, meta={})
        db.add(task)
        db.flush()
        created.append(TaskSummary.model_validate(task).model_dump())
    db.commit()
    return {"created": created, "errors": []}
