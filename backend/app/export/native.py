"""Native JSON dump: full task envelope with the selected export annotation."""

from ..models import Project, Task
from .select import export_annotation


def to_native(project: Project, tasks: list[Task], include: str = "approved") -> dict:
    out_tasks = []
    for task in tasks:
        ann = export_annotation(task, include)
        if ann is None:
            continue
        out_tasks.append(
            {
                "id": task.id,
                "data": task.data,
                "meta": task.meta,
                "annotation": {
                    "result": ann.result,
                    "status": ann.status,
                    "origin": ann.origin,
                    "is_ground_truth": ann.is_ground_truth,
                },
            }
        )
    return {
        "project": {"id": project.id, "name": project.name, "modality": project.modality,
                    "label_config": project.label_config},
        "tasks": out_tasks,
    }
