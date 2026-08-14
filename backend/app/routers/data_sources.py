"""Beat 0: simulated S3 source. Only the wire connection is fake — file reveal is a
real background job over real rows, and import genuinely creates tasks."""

import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import SessionLocal, get_db
from ..jobs import submit_job, update_progress
from ..models import DataSource, Job, SourceFile, Task
from ..schemas import DataSourceOut, ImportIn, SourceFileOut

router = APIRouter(prefix="/api", tags=["data-sources"])

REVEAL_BATCH = 3
REVEAL_DELAY_S = 0.35


def _counts(db: Session, source_id: int, revealed_only: bool = True) -> dict:
    q = (
        select(SourceFile.media_type, func.count())
        .where(SourceFile.data_source_id == source_id)
        .group_by(SourceFile.media_type)
    )
    total = {mt: n for mt, n in db.execute(q).all()}
    revealed = {
        mt: n
        for mt, n in db.execute(q.where(SourceFile.revealed == True)).all()  # noqa: E712
    }
    return {"total": total, "revealed": revealed if revealed_only else total}


@router.get("/data-sources", response_model=list[DataSourceOut])
def list_sources(db: Session = Depends(get_db)):
    sources = db.execute(select(DataSource).order_by(DataSource.id)).scalars().all()
    out = []
    for s in sources:
        so = DataSourceOut.model_validate(s)
        so.counts_by_type = _counts(db, s.id)
        out.append(so)
    return out


@router.post("/data-sources/{source_id}/connect", status_code=202)
def connect_source(source_id: int, db: Session = Depends(get_db)):
    source = db.get(DataSource, source_id)
    if not source:
        raise HTTPException(404)
    if source.status == "connected":
        return {"job_id": None, "status": "connected"}
    source.status = "connecting"
    job = Job(kind="source_sync", params={"source_id": source_id})
    db.add(job)
    db.commit()
    job_id = job.id

    def run(jid: str) -> None:
        while True:
            with SessionLocal() as jdb:
                hidden = (
                    jdb.execute(
                        select(SourceFile)
                        .where(SourceFile.data_source_id == source_id, SourceFile.revealed == False)  # noqa: E712
                        .order_by(SourceFile.id)
                        .limit(REVEAL_BATCH)
                    )
                    .scalars()
                    .all()
                )
                total = jdb.execute(
                    select(func.count(SourceFile.id)).where(SourceFile.data_source_id == source_id)
                ).scalar() or 1
                if not hidden:
                    src = jdb.get(DataSource, source_id)
                    src.status = "connected"
                    src.connected_at = datetime.now(timezone.utc)
                    jdb.commit()
                    break
                for f in hidden:
                    f.revealed = True
                jdb.commit()
                done = jdb.execute(
                    select(func.count(SourceFile.id)).where(
                        SourceFile.data_source_id == source_id, SourceFile.revealed == True  # noqa: E712
                    )
                ).scalar() or 0
            update_progress(jid, done / total)
            time.sleep(REVEAL_DELAY_S)

    submit_job(job_id, run)
    return {"job_id": job_id}


@router.get("/data-sources/{source_id}/files")
def list_files(source_id: int, limit: int = 200, offset: int = 0, db: Session = Depends(get_db)):
    files = (
        db.execute(
            select(SourceFile)
            .where(SourceFile.data_source_id == source_id, SourceFile.revealed == True)  # noqa: E712
            .order_by(SourceFile.id)
            .limit(limit)
            .offset(offset)
        )
        .scalars()
        .all()
    )
    return {
        "items": [SourceFileOut.model_validate(f).model_dump() for f in files],
        "counts_by_type": _counts(db, source_id),
    }


@router.post("/data-sources/{source_id}/import")
def import_files(source_id: int, body: ImportIn, db: Session = Depends(get_db)):
    source = db.get(DataSource, source_id)
    if not source:
        raise HTTPException(404)
    created: dict[str, int] = {}
    for mapping in body.mappings:
        files = (
            db.execute(
                select(SourceFile).where(
                    SourceFile.data_source_id == source_id,
                    SourceFile.media_type == mapping.media_type,
                    SourceFile.revealed == True,  # noqa: E712
                    SourceFile.imported_task_id.is_(None),
                )
            )
            .scalars()
            .all()
        )
        n = 0
        for f in files:
            meta = dict((source.config.get("file_meta") or {}).get(f.key, {}))
            if mapping.media_type == "text":
                data = {"text": meta.pop("__text", "")}
            else:
                data = {mapping.media_type: f"/media/{f.local_path}"}
            task = Task(project_id=mapping.project_id, data=data, meta=meta)
            db.add(task)
            db.flush()
            f.imported_task_id = task.id
            n += 1
        created[mapping.media_type] = n
    db.commit()
    return {"created": created}


@router.post("/data-sources/{source_id}/reset")
def reset_source(source_id: int, db: Session = Depends(get_db)):
    source = db.get(DataSource, source_id)
    if not source:
        raise HTTPException(404)
    files = db.execute(select(SourceFile).where(SourceFile.data_source_id == source_id)).scalars().all()
    for f in files:
        if f.imported_task_id:
            task = db.get(Task, f.imported_task_id)
            if task:
                db.delete(task)
            f.imported_task_id = None
        f.revealed = False
    source.status = "disconnected"
    source.connected_at = None
    db.commit()
    return {"ok": True}
