"""Pick the export annotation per task: ground truth > approved > (include=all: submitted)."""

from ..models import Task


def export_annotation(task: Task, include: str = "approved"):
    anns = task.annotations
    gt = [a for a in anns if a.is_ground_truth]
    if gt:
        return gt[0]
    approved = [a for a in anns if a.status == "approved"]
    if approved:
        return approved[0]
    if include == "all":
        submitted = [a for a in anns if a.status == "submitted"]
        if submitted:
            return submitted[0]
    return None
