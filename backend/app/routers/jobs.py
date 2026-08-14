from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Job
from ..schemas import JobOut

router = APIRouter(prefix="/api", tags=["jobs"])


@router.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: str, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404)
    return job


@router.get("/projects/{project_id}/jobs", response_model=list[JobOut])
def project_jobs(project_id: int, active: bool = False, db: Session = Depends(get_db)):
    q = select(Job).where(Job.project_id == project_id).order_by(Job.created_at.desc())
    if active:
        q = q.where(Job.status.in_(["queued", "running"]))
    return db.execute(q.limit(20)).scalars().all()
