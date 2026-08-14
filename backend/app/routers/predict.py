"""Per-task prediction, interactive SAM, and the project-level batch auto-annotate job."""

import copy
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import ai
from ..db import SessionLocal, get_db
from ..jobs import submit_job, update_progress
from ..models import Annotation, Job, Prediction, Project, Task
from ..schemas import AutoAnnotateIn, JobOut, PredictIn, PredictionOut, SamIn
from ..stats import recompute_task_status

router = APIRouter(prefix="/api", tags=["predict"])


def _run_provider_and_store(db: Session, task: Task, project: Project, provider) -> tuple[Prediction, dict]:
    payload = provider.predict(task.data, task.meta, project.label_config)
    pred = Prediction(
        task_id=task.id,
        result=payload["result"],
        score=payload["score"],
        model_version=payload["model_version"],
    )
    db.add(pred)
    db.commit()
    db.refresh(pred)
    return pred, payload.get("diagnostics") or {}


@router.post("/tasks/{task_id}/predict")
def predict_task(task_id: int, body: PredictIn, db: Session = Depends(get_db)):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404)
    project = db.get(Project, task.project_id)
    provider = ai.get_provider(project.modality, body.provider)
    if provider is None or not provider.available():
        raise HTTPException(422, f"no provider '{body.provider}' for modality '{project.modality}'")

    if not provider.is_async:
        pred, diagnostics = _run_provider_and_store(db, task, project, provider)
        return PredictionOut.model_validate(pred).model_dump() | {"diagnostics": diagnostics}

    job = Job(kind=f"{project.modality}_predict", task_id=task.id, project_id=project.id,
              params={"provider": body.provider})
    db.add(job)
    db.commit()
    job_id = job.id

    def run(jid: str) -> None:
        with SessionLocal() as jdb:
            jtask = jdb.get(Task, task_id)
            jproject = jdb.get(Project, jtask.project_id)
            payload = provider.predict(
                jtask.data, jtask.meta, jproject.label_config,
                progress_cb=lambda p: update_progress(jid, p),
            )
            pred = Prediction(
                task_id=jtask.id, result=payload["result"],
                score=payload["score"], model_version=payload["model_version"],
            )
            jdb.add(pred)
            jdb.commit()
            # the async path returns via polling, so diagnostics ride on the job row
            update_progress(
                jid, 1.0, counts={"diagnostics": payload.get("diagnostics") or {}},
                prediction_id=pred.id,
            )

    submit_job(job_id, run)
    return JobOut.model_validate(db.get(Job, job_id)).model_dump() | {"job_id": job_id}


@router.post("/tasks/{task_id}/sam")
def sam_segment(task_id: int, body: SamIn, db: Session = Depends(get_db)):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404)
    project = db.get(Project, task.project_id)
    labels = project.label_config.get("labels") or [{"name": "object"}]
    item = ai.sam.segment(task.data["image"], body.points, labels[0]["name"])
    if item is None:
        raise HTTPException(422, "no mask found at that point")
    return item


@router.post("/projects/{project_id}/auto-annotate", status_code=202)
def auto_annotate(project_id: int, body: AutoAnnotateIn, db: Session = Depends(get_db)):
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404)
    provider = ai.get_provider(project.modality, body.provider)
    if provider is None or not provider.available():
        raise HTTPException(422, f"no provider '{body.provider}' for modality '{project.modality}'")

    q = select(Task.id).where(Task.project_id == project_id, Task.status == "unlabeled")
    if body.task_ids:
        q = select(Task.id).where(Task.project_id == project_id, Task.id.in_(body.task_ids))
    task_ids = [tid for (tid,) in db.execute(q).all()]
    if body.provider == "llm" and not body.task_ids:
        task_ids = task_ids[:6]  # cost/latency cap for LLM batches

    job = Job(
        kind="auto_annotate", project_id=project_id,
        params={"provider": body.provider, "confidence_threshold": body.confidence_threshold,
                "task_ids": task_ids, "user_id": body.user_id},
        counts={"processed": 0, "total": len(task_ids), "auto_labeled": 0, "flagged": 0},
    )
    db.add(job)
    db.commit()
    job_id = job.id
    threshold = body.confidence_threshold
    user_id = body.user_id

    def run(jid: str) -> None:
        counts = {"processed": 0, "total": len(task_ids), "auto_labeled": 0, "flagged": 0}
        for i, tid in enumerate(task_ids):
            with SessionLocal() as jdb:  # one transaction per task → grid can poll mid-job
                task = jdb.get(Task, tid)
                if task is None or task.status not in ("unlabeled", "in_progress"):
                    counts["processed"] += 1
                    continue
                jproject = jdb.get(Project, task.project_id)
                payload = provider.predict(task.data, task.meta, jproject.label_config)
                pred = Prediction(
                    task_id=tid, result=payload["result"],
                    score=payload["score"], model_version=payload["model_version"],
                )
                jdb.add(pred)
                jdb.flush()

                high = [it for it in payload["result"] if (it.get("score") or 0) >= threshold]
                low = [it for it in payload["result"] if (it.get("score") or 0) < threshold]
                if high:
                    draft = Annotation(
                        task_id=tid, result=copy.deepcopy(high), status="draft",
                        origin="prediction", parent_prediction_id=pred.id, created_by=user_id,
                    )
                    jdb.add(draft)
                    counts["auto_labeled"] += 1
                # Flag when the model found nothing, or low-confidence detections are a
                # meaningful share (>1/3) of the result — a lone borderline box shouldn't
                # send an otherwise-confident task to review.
                flagged = not payload["result"] or len(low) > len(payload["result"]) / 3
                reason = None
                if not payload["result"]:
                    reason = "no_detections"
                elif flagged:
                    reason = "low_confidence"
                if flagged:
                    counts["flagged"] += 1
                # badge shows the weakest auto-accepted label; fall back to weakest overall
                scores = [it.get("score") or 0 for it in (high or payload["result"])]
                task.auto_label = {
                    "job_id": jid, "provider": body.provider, "threshold": threshold,
                    "min_score": round(min(scores), 3) if scores else None,
                    "flagged": flagged, "reason": reason,
                }
                jdb.flush()
                recompute_task_status(jdb, task)
                jdb.commit()
            counts["processed"] += 1
            update_progress(jid, counts["processed"] / max(len(task_ids), 1), counts=dict(counts))

    submit_job(job_id, run)
    return {"job_id": job_id}
