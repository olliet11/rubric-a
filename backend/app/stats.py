"""Aggregation queries for project stats and the dashboard."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from . import qa
from .models import Annotation, Project, Task
from .schemas import ProjectStats


def project_stats(db: Session, project: Project) -> ProjectStats:
    tasks = (
        db.execute(
            select(Task).options(selectinload(Task.annotations)).where(Task.project_id == project.id)
        )
        .scalars()
        .all()
    )
    s = ProjectStats(total=len(tasks))
    qualities: list[float] = []
    agreements: list[float] = []
    for t in tasks:
        anns = t.annotations
        if t.status == "unlabeled":
            s.unlabeled += 1
        elif t.status == "in_progress":
            s.draft += 1
        elif t.status == "submitted":
            s.submitted += 1
        elif t.status == "reviewed":
            s.reviewed += 1
        if any(a.status == "approved" for a in anns):
            s.approved += 1
        if anns and all(a.status == "rejected" for a in anns if a.status != "draft") and any(
            a.status == "rejected" for a in anns
        ):
            s.rejected += 1
        if t.auto_label and t.auto_label.get("flagged"):
            s.flagged += 1
        s.labels_total += sum(len(a.result) for a in anns if a.status != "rejected")
        q = qa.task_quality(anns)
        if q is not None:
            qualities.append(q)
        submitted = [a for a in anns if a.status in ("submitted", "approved")]
        if len(submitted) >= 2:
            score, _ = qa.agreement(submitted[0].result, submitted[1].result)
            agreements.append(score)
    labeled = s.total - s.unlabeled
    s.progress_pct = round(100.0 * labeled / s.total, 1) if s.total else 0.0
    s.quality_pct = round(100.0 * sum(qualities) / len(qualities), 1) if qualities else None
    s.agreement_pct = round(100.0 * sum(agreements) / len(agreements), 1) if agreements else None
    return s


def dashboard_stats(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=7)
    two_weeks_ago = now - timedelta(days=14)

    anns = db.execute(select(Annotation).where(Annotation.created_at >= two_weeks_ago)).scalars().all()
    labels_week = 0
    per_day: dict[str, int] = defaultdict(int)
    for a in anns:
        created = a.created_at if a.created_at.tzinfo else a.created_at.replace(tzinfo=timezone.utc)
        n = len(a.result)
        per_day[created.date().isoformat()] += n
        if created >= week_ago:
            labels_week += n

    days = [(now - timedelta(days=i)).date().isoformat() for i in range(13, -1, -1)]
    throughput = [{"date": d, "labels": per_day.get(d, 0)} for d in days]

    pending_review = (
        db.execute(select(func.count(Annotation.id)).where(Annotation.status == "submitted")).scalar() or 0
    )
    active_projects = db.execute(select(func.count(Project.id))).scalar() or 0

    projects = db.execute(select(Project)).scalars().all()
    qualities = []
    for p in projects:
        st = project_stats(db, p)
        if st.quality_pct is not None:
            qualities.append(st.quality_pct)
    avg_quality = round(sum(qualities) / len(qualities), 1) if qualities else None

    return {
        "labels_week": labels_week,
        "throughput": throughput,
        "active_projects": active_projects,
        "avg_quality": avg_quality,
        "pending_review": pending_review,
    }


def recompute_task_status(db: Session, task: Task) -> None:
    """Denormalized task.status from its annotations."""
    anns = [a for a in task.annotations]
    if any(a.is_ground_truth or a.status in ("approved", "rejected") for a in anns):
        task.status = "reviewed"
    elif any(a.status == "submitted" for a in anns):
        task.status = "submitted"
    elif any(a.status == "draft" for a in anns):
        task.status = "in_progress"
    else:
        task.status = "unlabeled"
    db.add(task)
