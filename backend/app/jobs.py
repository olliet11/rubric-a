"""In-process background job runner (POC-scale; survives LB timeouts via polling)."""

from __future__ import annotations

import logging
import traceback
from concurrent.futures import ThreadPoolExecutor
from typing import Callable

from .db import SessionLocal
from .models import Job

log = logging.getLogger(__name__)

_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="job")


def submit_job(job_id: str, fn: Callable[[str], None]) -> None:
    """Run fn(job_id) on the pool; fn owns its DB sessions and progress updates."""

    def _run() -> None:
        _update(job_id, status="running")
        try:
            fn(job_id)
            _update(job_id, status="done", progress=1.0)
        except Exception as exc:  # noqa: BLE001 — job errors must land in the jobs table
            log.exception("job %s failed", job_id)
            _update(job_id, status="error", error=f"{exc}\n{traceback.format_exc(limit=5)}")

    _executor.submit(_run)


def _update(job_id: str, **fields) -> None:
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        if job is None:
            return
        for k, v in fields.items():
            setattr(job, k, v)
        db.commit()


def update_progress(job_id: str, progress: float, counts: dict | None = None, **fields) -> None:
    payload = {"progress": min(max(progress, 0.0), 1.0), **fields}
    if counts is not None:
        payload["counts"] = counts
    _update(job_id, **payload)
