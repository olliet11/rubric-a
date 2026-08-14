import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..export.coco import to_coco
from ..export.jsonl import to_jsonl
from ..export.native import to_native
from ..export.yolo import to_yolo_zip
from ..models import Project, Task

router = APIRouter(prefix="/api", tags=["export"])


@router.get("/projects/{project_id}/export")
def export_project(
    project_id: int,
    format: str = "json",
    include: str = "approved",
    db: Session = Depends(get_db),
):
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404)
    tasks = (
        db.execute(
            select(Task).options(selectinload(Task.annotations)).where(Task.project_id == project_id).order_by(Task.id)
        )
        .scalars()
        .all()
    )
    stem = project.name.lower().replace(" ", "_")
    if format == "coco":
        payload = json.dumps(to_coco(project, tasks, include), indent=2)
        return Response(payload, media_type="application/json",
                        headers={"Content-Disposition": f'attachment; filename="{stem}_coco.json"'})
    if format == "yolo":
        blob = to_yolo_zip(project, tasks, include)
        return Response(blob, media_type="application/zip",
                        headers={"Content-Disposition": f'attachment; filename="{stem}_yolo.zip"'})
    if format == "jsonl":
        return Response(to_jsonl(tasks, include), media_type="application/x-ndjson",
                        headers={"Content-Disposition": f'attachment; filename="{stem}.jsonl"'})
    payload = json.dumps(to_native(project, tasks, include), indent=2)
    return Response(payload, media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{stem}.json"'})
