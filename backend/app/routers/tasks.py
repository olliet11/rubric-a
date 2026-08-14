from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import select

from ..db import get_db
from ..models import Annotation, Task
from ..schemas import AnnotationIn, AnnotationOut, TaskOut
from ..stats import recompute_task_status

router = APIRouter(prefix="/api", tags=["tasks"])


@router.get("/tasks/{task_id}/waveform")
def task_waveform(task_id: int, buckets: int = 800, db: Session = Depends(get_db)):
    """Server-side waveform peaks so the client never decodes audio: [min,max] pairs per bucket."""
    import numpy as np
    import soundfile as sf

    from ..util import resolve_media

    task = db.get(Task, task_id)
    if not task or "audio" not in task.data:
        raise HTTPException(404)
    data, samplerate = sf.read(str(resolve_media(task.data["audio"])), always_2d=True)
    mono = data.mean(axis=1)
    n = len(mono)
    buckets = min(buckets, max(n // 2, 1))
    edges = np.linspace(0, n, buckets + 1, dtype=int)
    peaks = []
    for i in range(buckets):
        seg = mono[edges[i] : edges[i + 1]]
        if len(seg) == 0:
            peaks.extend([0.0, 0.0])
        else:
            peaks.extend([round(float(seg.min()), 4), round(float(seg.max()), 4)])
    return {"peaks": peaks, "duration": n / samplerate}


@router.get("/tasks/{task_id}", response_model=TaskOut)
def get_task(task_id: int, db: Session = Depends(get_db)):
    task = db.execute(
        select(Task)
        .options(selectinload(Task.annotations), selectinload(Task.predictions))
        .where(Task.id == task_id)
    ).scalar_one_or_none()
    if not task:
        raise HTTPException(404)
    return task


@router.post("/tasks/{task_id}/annotations", response_model=AnnotationOut, status_code=201)
def create_annotation(task_id: int, body: AnnotationIn, db: Session = Depends(get_db)):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404)
    # One annotation per task per user: update in place if it exists.
    existing = db.execute(
        select(Annotation).where(
            Annotation.task_id == task_id,
            Annotation.created_by == body.user_id,
            Annotation.is_ground_truth == False,  # noqa: E712
        )
    ).scalar_one_or_none()
    if existing:
        existing.result = body.result
        existing.status = body.status
        existing.origin = body.origin
        existing.parent_prediction_id = body.parent_prediction_id
        existing.lead_time_s = body.lead_time_s
        ann = existing
    else:
        ann = Annotation(
            task_id=task_id,
            result=body.result,
            status=body.status,
            origin=body.origin,
            parent_prediction_id=body.parent_prediction_id,
            created_by=body.user_id,
            lead_time_s=body.lead_time_s,
        )
        db.add(ann)
    # Submitting clears the batch auto-label badge for this task.
    if body.status == "submitted" and task.auto_label:
        task.auto_label = None
    db.flush()
    recompute_task_status(db, task)
    db.commit()
    db.refresh(ann)
    return ann
