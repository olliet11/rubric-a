import type {
  Annotation,
  DashboardStats,
  DataSource,
  HealthStatus,
  Job,
  NewProject,
  Prediction,
  Project,
  ResultItem,
  ReviewQueueEntry,
  SourceFile,
  Task,
  TaskSummary,
  User,
} from './types'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${res.status} ${res.statusText}: ${body.slice(0, 300)}`)
  }
  return res.json()
}

export const api = {
  health: () => req<HealthStatus>('/health'),
  users: () => req<User[]>('/api/users'),
  dashboard: () => req<DashboardStats>('/api/stats/dashboard'),
  projects: () => req<Project[]>('/api/projects'),
  project: (id: number) => req<Project>(`/api/projects/${id}`),
  createProject: (body: NewProject) =>
    req<Project>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  tasks: (projectId: number, params = '') =>
    req<{ total: number; items: TaskSummary[] }>(`/api/projects/${projectId}/tasks?limit=200${params}`),
  task: (id: number) => req<Task>(`/api/tasks/${id}`),
  saveAnnotation: (
    taskId: number,
    body: {
      result: ResultItem[]
      origin: string
      user_id: number
      status?: string
      parent_prediction_id?: number | null
      lead_time_s?: number
    },
  ) => req<Annotation>(`/api/tasks/${taskId}/annotations`, { method: 'POST', body: JSON.stringify(body) }),
  review: (annotationId: number, body: { verdict: string; comment?: string; user_id: number }) =>
    req<Annotation>(`/api/annotations/${annotationId}/review`, { method: 'POST', body: JSON.stringify(body) }),
  predict: (taskId: number, provider = 'local') =>
    req<Prediction | (Job & { job_id: string })>(`/api/tasks/${taskId}/predict`, {
      method: 'POST',
      body: JSON.stringify({ provider }),
    }),
  sam: (taskId: number, points: { x: number; y: number; positive: boolean }[]) =>
    req<ResultItem>(`/api/tasks/${taskId}/sam`, { method: 'POST', body: JSON.stringify({ points }) }),
  autoAnnotate: (projectId: number, body: { provider: string; confidence_threshold: number; user_id: number }) =>
    req<{ job_id: string }>(`/api/projects/${projectId}/auto-annotate`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  job: (id: string) => req<Job>(`/api/jobs/${id}`),
  projectJobs: (projectId: number, active = true) =>
    req<Job[]>(`/api/projects/${projectId}/jobs?active=${active}`),
  reviewQueue: (projectId: number) => req<ReviewQueueEntry[]>(`/api/projects/${projectId}/review-queue`),
  consensus: (
    taskId: number,
    body: { result: ResultItem[]; source_annotation_ids: number[]; decisions: Record<string, string>; user_id: number },
  ) => req<Annotation>(`/api/tasks/${taskId}/consensus`, { method: 'POST', body: JSON.stringify(body) }),
  sources: () => req<DataSource[]>('/api/data-sources'),
  connectSource: (id: number) => req<{ job_id: string | null }>(`/api/data-sources/${id}/connect`, { method: 'POST' }),
  sourceFiles: (id: number) =>
    req<{ items: SourceFile[]; counts_by_type: DataSource['counts_by_type'] }>(`/api/data-sources/${id}/files`),
  importSource: (id: number, mappings: { media_type: string; project_id: number }[]) =>
    req<{ created: Record<string, number> }>(`/api/data-sources/${id}/import`, {
      method: 'POST',
      body: JSON.stringify({ mappings }),
    }),
  resetSource: (id: number) => req<{ ok: boolean }>(`/api/data-sources/${id}/reset`, { method: 'POST' }),
  exportUrl: (projectId: number, format: string, include = 'approved') =>
    `/api/projects/${projectId}/export?format=${format}&include=${include}`,
  uploadTasks: async (projectId: number, files: File[]) => {
    const form = new FormData()
    for (const f of files) form.append('files', f)
    const res = await fetch(`/api/projects/${projectId}/tasks/upload`, { method: 'POST', body: form })
    if (!res.ok) throw new Error((await res.text()).slice(0, 300))
    return res.json() as Promise<{ created: unknown[]; errors: { file: string; error: string }[] }>
  },
  pasteTextTasks: (projectId: number, text: string) =>
    req<{ created: unknown[]; errors: [] }>(`/api/projects/${projectId}/tasks/text`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  ontologyUsage: (projectId: number) => req<Record<string, number>>(`/api/projects/${projectId}/ontology/usage`),
  updateOntology: (
    projectId: number,
    body: { labels: { name: string; color: string; hotkey?: string | null }[]; renames: Record<string, string> },
  ) =>
    req<{ label_config: unknown; renamed_items: number; stripped_items: number; deleted_labels: string[] }>(
      `/api/projects/${projectId}/ontology`,
      { method: 'PUT', body: JSON.stringify(body) },
    ),
}
