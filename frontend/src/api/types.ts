export interface User {
  id: number
  name: string
  role: 'annotator' | 'reviewer'
  color: string
}

export interface LabelDef {
  name: string
  color: string
  hotkey?: string
}

export interface LabelConfig {
  control_type: string
  labels: LabelDef[]
  class_map?: Record<string, string>
}

export interface ProjectStats {
  total: number
  unlabeled: number
  draft: number
  submitted: number
  reviewed: number
  approved: number
  rejected: number
  flagged: number
  progress_pct: number
  quality_pct: number | null
  agreement_pct: number | null
  labels_total: number
}

export type Modality = 'image' | 'text' | 'video' | 'audio'

export interface Project {
  id: number
  name: string
  description: string
  modality: Modality
  label_config: LabelConfig
  guidelines: string
  featured: boolean
  created_at: string
  stats: ProjectStats
}

export interface NewProject {
  name: string
  modality: Modality
  description?: string
  guidelines?: string
  labels?: { name: string; color: string; hotkey?: string | null }[]
}

export interface ResultValue {
  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number
  rectanglelabels?: string[]
  points?: number[][]
  polygonlabels?: string[]
  start?: number
  end?: number
  text?: string
  labels?: string[]
  audiolabels?: string[]
  choices?: string[]
  framesCount?: number
  sequences?: VideoKeyframe[]
}

export interface VideoKeyframe {
  frame: number
  x: number
  y: number
  width: number
  height: number
  enabled: boolean
}

export interface ResultItem {
  id: string
  type: string
  from_name: string
  to_name: string
  score?: number
  original_width?: number
  original_height?: number
  value: ResultValue
}

export interface Annotation {
  id: number
  task_id: number
  result: ResultItem[]
  status: 'draft' | 'submitted' | 'approved' | 'rejected'
  origin: string
  parent_prediction_id: number | null
  created_by: number | null
  reviewed_by: number | null
  review_comment: string
  is_ground_truth: boolean
  source_annotation_ids: number[] | null
  created_at: string
  updated_at: string
  author_name?: string
  author_color?: string
}

/** Why a run produced what it did — the only way an empty suggestion list is
 *  distinguishable from a broken model. */
export interface PredictDiagnostics {
  detected_classes?: Record<string, number>
  unmapped_classes?: string[]
  unreachable_labels?: string[]
  emitted?: number
  notes?: string[]
}

export interface Prediction {
  id: number
  task_id: number
  result: ResultItem[]
  score: number | null
  model_version: string
  created_at: string
  diagnostics?: PredictDiagnostics
}

export interface AutoLabel {
  job_id: string
  provider: string
  threshold: number
  min_score: number | null
  flagged: boolean
  reason: string | null
}

export interface TaskSummary {
  id: number
  project_id: number
  data: Record<string, string>
  meta: Record<string, number>
  status: string
  auto_label: AutoLabel | null
  annotation_count: number
  prediction_count: number
  preview: ResultItem[]
}

export interface Task {
  id: number
  project_id: number
  data: Record<string, string>
  meta: Record<string, number>
  status: string
  auto_label: AutoLabel | null
  annotations: Annotation[]
  predictions: Prediction[]
}

export interface Job {
  id: string
  kind: string
  task_id: number | null
  project_id: number | null
  status: 'queued' | 'running' | 'done' | 'error'
  progress: number
  counts: {
    processed?: number
    total?: number
    auto_labeled?: number
    flagged?: number
    diagnostics?: PredictDiagnostics
  }
  prediction_id: number | null
  error: string | null
}

export interface DashboardStats {
  labels_week: number
  throughput: { date: string; labels: number }[]
  active_projects: number
  avg_quality: number | null
  pending_review: number
}

export interface AgreementDetail {
  matches: { a_id: string; b_id: string; iou?: number; a_labels?: string[]; b_labels?: string[] }[]
  label_conflicts: { a_id: string; b_id: string; iou?: number; a_labels?: string[]; b_labels?: string[] }[]
  only_a: string[]
  only_b: string[]
  mean_matched_iou?: number | null
}

export interface ReviewQueueEntry {
  task_id: number
  data: Record<string, string>
  meta: Record<string, number>
  status: string
  resolved: boolean
  annotations: Annotation[]
  agreement: { score: number; detail: AgreementDetail } | null
}

export interface DataSource {
  id: number
  name: string
  kind: string
  config: Record<string, any>
  status: 'disconnected' | 'connecting' | 'connected'
  connected_at: string | null
  counts_by_type: { total: Record<string, number>; revealed: Record<string, number> }
}

export interface SourceFile {
  id: number
  key: string
  media_type: string
  size_bytes: number
  imported_task_id: number | null
}

export interface HealthStatus {
  ok: boolean
  models: Record<string, 'loading' | 'ready' | 'error' | 'disabled'>
}
