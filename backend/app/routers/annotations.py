from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Annotation, Task
from ..schemas import AnnotationOut, AnnotationPatch, ReviewIn
from ..stats import recompute_task_status

router = APIRouter(prefix="/api", tags=["annotations"])


@router.patch("/annotations/{annotation_id}", response_model=AnnotationOut)
def patch_annotation(annotation_id: int, body: AnnotationPatch, db: Session = Depends(get_db)):
    ann = db.get(Annotation, annotation_id)
    if not ann:
        raise HTTPException(404)
    if body.result is not None:
        ann.result = body.result
    if body.status is not None:
        ann.status = body.status
    task = db.get(Task, ann.task_id)
    db.flush()
    recompute_task_status(db, task)
    db.commit()
    db.refresh(ann)
    return ann


@router.post("/annotations/{annotation_id}/review", response_model=AnnotationOut)
def review_annotation(annotation_id: int, body: ReviewIn, db: Session = Depends(get_db)):
    if body.verdict not in ("approved", "rejected"):
        raise HTTPException(422, "verdict must be approved|rejected")
    ann = db.get(Annotation, annotation_id)
    if not ann:
        raise HTTPException(404)
    ann.status = body.verdict
    ann.reviewed_by = body.user_id
    ann.review_comment = body.comment
    task = db.get(Task, ann.task_id)
    db.flush()
    recompute_task_status(db, task)
    db.commit()
    db.refresh(ann)
    return ann
