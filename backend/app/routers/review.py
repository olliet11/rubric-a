"""Consensus QA: review queue, agreement, consensus resolution."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import qa
from ..db import get_db
from ..models import Annotation, Task
from ..schemas import AgreementOut, AnnotationOut, ConsensusIn
from ..stats import recompute_task_status

router = APIRouter(prefix="/api", tags=["review"])


def _reviewable(task: Task) -> list[Annotation]:
    return [a for a in task.annotations if a.status in ("submitted", "approved", "rejected") and not a.is_ground_truth]


@router.get("/projects/{project_id}/review-queue")
def review_queue(project_id: int, db: Session = Depends(get_db)):
    tasks = (
        db.execute(
            select(Task)
            .options(selectinload(Task.annotations).selectinload(Annotation.author))
            .where(Task.project_id == project_id)
        )
        .scalars()
        .all()
    )
    queue = []
    for t in tasks:
        anns = _reviewable(t)
        if not anns:
            continue
        submitted = [a for a in anns if a.status == "submitted"]
        entry = {
            "task_id": t.id,
            "data": t.data,
            "meta": t.meta,
            "status": t.status,
            "resolved": any(a.is_ground_truth for a in t.annotations),
            "annotations": [
                AnnotationOut.model_validate(a).model_dump()
                | {"author_name": a.author.name if a.author else "—", "author_color": a.author.color if a.author else "#888"}
                for a in anns
            ],
            "agreement": None,
        }
        if len(submitted) >= 2:
            score, detail = qa.agreement(submitted[0].result, submitted[1].result)
            entry["agreement"] = {"score": round(score, 3), "detail": detail}
        queue.append(entry)
    # unresolved disagreements first, then by task id
    queue.sort(key=lambda e: (e["resolved"], e["agreement"]["score"] if e["agreement"] else 1.1, e["task_id"]))
    return queue


@router.get("/tasks/{task_id}/agreement", response_model=AgreementOut)
def task_agreement(task_id: int, db: Session = Depends(get_db)):
    task = db.execute(
        select(Task).options(selectinload(Task.annotations)).where(Task.id == task_id)
    ).scalar_one_or_none()
    if not task:
        raise HTTPException(404)
    submitted = [a for a in _reviewable(task) if a.status == "submitted"]
    if len(submitted) < 2:
        raise HTTPException(422, "need two submitted annotations")
    score, detail = qa.agreement(submitted[0].result, submitted[1].result)
    return AgreementOut(score=round(score, 3), detail=detail)


@router.post("/tasks/{task_id}/consensus", response_model=AnnotationOut)
def resolve_consensus(task_id: int, body: ConsensusIn, db: Session = Depends(get_db)):
    task = db.execute(
        select(Task).options(selectinload(Task.annotations)).where(Task.id == task_id)
    ).scalar_one_or_none()
    if not task:
        raise HTTPException(404)
    gt = Annotation(
        task_id=task_id,
        result=body.result,
        status="approved",
        origin="consensus",
        created_by=body.user_id,
        reviewed_by=body.user_id,
        is_ground_truth=True,
        source_annotation_ids=body.source_annotation_ids,
    )
    db.add(gt)
    for ann_id_str, verdict in body.decisions.items():
        ann = db.get(Annotation, int(ann_id_str))
        if ann and ann.task_id == task_id and verdict in ("approved", "rejected"):
            ann.status = verdict
            ann.reviewed_by = body.user_id
    db.flush()
    recompute_task_status(db, task)
    task.status = "reviewed"
    db.commit()
    db.refresh(gt)
    return gt
