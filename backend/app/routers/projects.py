from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import Annotation, Prediction, Project, Task
from ..ontology import CONTROL_TYPES, apply_ontology, label_usage, normalize_labels, starter_labels
from ..schemas import OntologyIn, ProjectIn, ProjectOut, TaskPage, TaskSummary
from ..stats import dashboard_stats, project_stats

router = APIRouter(prefix="/api", tags=["projects"])


def _with_stats(db: Session, project: Project) -> ProjectOut:
    out = ProjectOut.model_validate(project)
    out.stats = project_stats(db, project)
    return out


@router.get("/projects", response_model=list[ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    projects = db.execute(select(Project).order_by(Project.id)).scalars().all()
    return [_with_stats(db, p) for p in projects]


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create_project(body: ProjectIn, db: Session = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "project name is required")
    if body.modality not in CONTROL_TYPES:
        raise HTTPException(422, f"modality must be one of: {', '.join(CONTROL_TYPES)}")
    try:
        labels = normalize_labels([lb.model_dump() for lb in body.labels] or starter_labels(body.modality))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    project = Project(
        name=name,
        description=body.description.strip(),
        modality=body.modality,
        guidelines=body.guidelines.strip(),
        label_config={"control_type": CONTROL_TYPES[body.modality], "labels": labels},
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _with_stats(db, project)


@router.get("/projects/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404)
    return _with_stats(db, p)


@router.get("/projects/{project_id}/ontology/usage")
def ontology_usage(project_id: int, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404)
    return label_usage(db, p)


@router.put("/projects/{project_id}/ontology")
def update_ontology(project_id: int, body: OntologyIn, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404)
    try:
        labels = normalize_labels([lb.model_dump() for lb in body.labels])
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    summary = apply_ontology(db, p, labels, body.renames)
    return {"label_config": p.label_config, **summary}


@router.get("/projects/{project_id}/tasks", response_model=TaskPage)
def list_tasks(
    project_id: int,
    status: str | None = None,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    q = select(Task).where(Task.project_id == project_id)
    if status:
        q = q.where(Task.status == status)
    total = db.execute(select(func.count()).select_from(q.subquery())).scalar() or 0
    tasks = (
        db.execute(
            q.options(selectinload(Task.annotations), selectinload(Task.predictions))
            .order_by(Task.id)
            .limit(limit)
            .offset(offset)
        )
        .scalars()
        .all()
    )
    items = []
    for t in tasks:
        ts = TaskSummary.model_validate(t)
        ts.annotation_count = len(t.annotations)
        ts.prediction_count = len(t.predictions)
        # grid overlay preview: boxes from the latest non-rejected annotation
        for a in sorted(t.annotations, key=lambda a: a.updated_at or a.created_at, reverse=True):
            if a.status != "rejected":
                ts.preview = [it for it in a.result if it.get("type") == "rectanglelabels"][:20]
                break
        items.append(ts)
    return TaskPage(total=total, items=items)


@router.get("/stats/dashboard")
def get_dashboard(db: Session = Depends(get_db)):
    return dashboard_stats(db)
