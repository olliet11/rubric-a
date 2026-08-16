from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    role: str
    color: str


class ProjectStats(BaseModel):
    total: int = 0
    unlabeled: int = 0
    draft: int = 0
    submitted: int = 0
    reviewed: int = 0
    approved: int = 0
    rejected: int = 0
    flagged: int = 0
    progress_pct: float = 0.0
    quality_pct: float | None = None
    agreement_pct: float | None = None
    labels_total: int = 0


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    description: str
    modality: str
    label_config: dict
    guidelines: str
    featured: bool
    created_at: datetime
    stats: ProjectStats | None = None


class AnnotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    task_id: int
    result: list
    status: str
    origin: str
    parent_prediction_id: int | None
    created_by: int | None
    reviewed_by: int | None
    review_comment: str
    is_ground_truth: bool
    source_annotation_ids: list | None
    created_at: datetime
    updated_at: datetime


class PredictionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    task_id: int
    result: list
    score: float | None
    model_version: str
    created_at: datetime


class TaskSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    data: dict
    meta: dict
    status: str
    auto_label: dict | None
    annotation_count: int = 0
    prediction_count: int = 0
    preview: list = Field(default_factory=list)  # draft/latest boxes for grid overlay


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    data: dict
    meta: dict
    status: str
    auto_label: dict | None
    annotations: list[AnnotationOut] = []
    predictions: list[PredictionOut] = []


class TaskPage(BaseModel):
    total: int
    items: list[TaskSummary]


class AnnotationIn(BaseModel):
    result: list
    origin: str = "manual"
    parent_prediction_id: int | None = None
    user_id: int
    status: str = "submitted"
    lead_time_s: float | None = None


class AnnotationPatch(BaseModel):
    result: list | None = None
    status: str | None = None


class ReviewIn(BaseModel):
    verdict: str  # approved | rejected
    comment: str = ""
    user_id: int


class PredictIn(BaseModel):
    provider: str = "local"


class SamIn(BaseModel):
    points: list[dict]  # [{x, y, positive}] percent coords


class AutoAnnotateIn(BaseModel):
    provider: str = "local"
    confidence_threshold: float = 0.6
    task_ids: list[int] | None = None
    user_id: int | None = None


class ConsensusIn(BaseModel):
    result: list
    source_annotation_ids: list[int]
    decisions: dict[str, str] = Field(default_factory=dict)  # annotation_id -> approved|rejected
    user_id: int


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    kind: str
    task_id: int | None
    project_id: int | None
    status: str
    progress: float
    counts: dict
    prediction_id: int | None
    error: str | None


class ImportMapping(BaseModel):
    media_type: str
    project_id: int


class ImportIn(BaseModel):
    mappings: list[ImportMapping]


class DataSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    kind: str
    config: dict
    status: str
    connected_at: datetime | None
    counts_by_type: dict[str, Any] = Field(default_factory=dict)


class SourceFileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    key: str
    media_type: str
    size_bytes: int
    imported_task_id: int | None


class AgreementOut(BaseModel):
    score: float
    detail: dict


class OntologyLabel(BaseModel):
    name: str
    color: str = "#7C5CFF"
    hotkey: str | None = None


class OntologyIn(BaseModel):
    labels: list[OntologyLabel]
    renames: dict[str, str] = Field(default_factory=dict)  # old name -> new name


class ProjectIn(BaseModel):
    name: str
    modality: str  # image | text | video | audio
    description: str = ""
    guidelines: str = ""
    # empty → the starter ontology for the modality
    labels: list[OntologyLabel] = Field(default_factory=list)
