import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Job, Project, TaskSummary } from '../api/types'
import { useApp } from '../store'
import AddTasks from '../components/AddTasks'
import ConsensusReview from '../components/ConsensusReview'
import ExportPanel from '../components/ExportPanel'
import OntologyEditor from '../components/OntologyEditor'
import { SegmentedProgress } from './DashboardPage'

function TaskCard({ t, project }: { t: TaskSummary; project: Project }) {
  const boxes = t.preview.filter((r) => r.type === 'rectanglelabels')
  const colorOf = (label?: string) => project.label_config.labels.find((l) => l.name === label)?.color ?? '#7C5CFF'
  const badge = t.auto_label ? (
    t.auto_label.flagged ? (
      <span className="rounded-full bg-warn/20 px-2 py-0.5 text-[11px] font-medium text-warn">⚠ needs review</span>
    ) : (
      <span className="rounded-full bg-good/20 px-2 py-0.5 text-[11px] font-medium text-good">
        ✦ auto-labeled{t.auto_label.min_score != null ? ` · ${t.auto_label.min_score.toFixed(2)}` : ''}
      </span>
    )
  ) : t.status === 'unlabeled' ? (
    <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-muted">unlabeled</span>
  ) : (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
        t.status === 'reviewed' ? 'bg-good/20 text-good' : t.status === 'submitted' ? 'bg-series/20 text-series' : 'bg-accent/20 text-accent'
      }`}
    >
      {t.status === 'in_progress' ? 'draft' : t.status}
    </span>
  )

  return (
    <Link
      to={`/projects/${project.id}/annotate/${t.id}`}
      className="group overflow-hidden rounded-lg border border-edge bg-surface transition-colors hover:border-accent/60"
    >
      <div className="relative aspect-[4/3] bg-raised">
        {project.modality === 'image' && (
          <>
            <img src={t.data.image} loading="lazy" className="h-full w-full object-cover" />
            {boxes.length > 0 && (
              <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                {boxes.map((b) => (
                  <rect
                    key={b.id}
                    x={b.value.x}
                    y={b.value.y}
                    width={b.value.width}
                    height={b.value.height}
                    fill="none"
                    stroke={colorOf(b.value.rectanglelabels?.[0])}
                    strokeWidth="0.8"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            )}
          </>
        )}
        {project.modality === 'video' && (
          <video src={`${t.data.video}#t=0.1`} preload="metadata" muted className="h-full w-full object-cover" />
        )}
        {project.modality === 'text' && (
          <div className="h-full w-full overflow-hidden p-3 text-[11px] leading-relaxed text-sub">
            {t.data.text?.slice(0, 220)}…
          </div>
        )}
        {project.modality === 'audio' && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted">
            <span className="text-3xl">🎧</span>
            <span className="text-xs">{t.meta.duration ? `${Math.round(t.meta.duration)}s` : 'audio'}</span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-xs text-muted">#{t.id}</span>
        {badge}
      </div>
    </Link>
  )
}

function AutoAnnotatePanel({
  project,
  onLaunched,
  onClose,
}: {
  project: Project
  onLaunched: () => void
  onClose: () => void
}) {
  const { currentUser } = useApp()
  const { data: health } = useQuery({ queryKey: ['health'], queryFn: api.health })
  const llmAvailable = health?.models?.[`${project.modality}:llm`] === 'ready' || health?.models?.[`${project.modality}:llm`] === 'loading'
  const [provider, setProvider] = useState('local')
  const [threshold, setThreshold] = useState(0.6)
  const [launching, setLaunching] = useState(false)

  async function run() {
    setLaunching(true)
    await api.autoAnnotate(project.id, {
      provider,
      confidence_threshold: threshold,
      user_id: currentUser?.id ?? 1,
    })
    setLaunching(false)
    onLaunched()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <div className="h-full w-[26rem] overflow-auto border-l border-edge bg-surface p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">✦ Auto-annotate</h2>
          <button onClick={onClose} className="text-muted hover:text-ink">✕</button>
        </div>
        <p className="mt-1 text-sm text-muted">
          Pick the labeling logic — the model drafts labels, humans confirm the edge cases.
        </p>

        <div className="mt-6 text-sm font-medium text-sub">Model</div>
        <div className="mt-2 space-y-2">
          <label className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${provider === 'local' ? 'border-accent bg-accent/10' : 'border-edge'}`}>
            <input type="radio" checked={provider === 'local'} onChange={() => setProvider('local')} />
            <div>
              <div className="text-sm font-medium">
                {project.modality === 'image' ? 'YOLO11n — object detection' : project.modality === 'text' ? 'spaCy NER — entity extraction' : project.modality === 'video' ? 'YOLO11n + ByteTrack' : 'faster-whisper'}
              </div>
              <div className="text-xs text-muted">local model · runs on this server · no data leaves</div>
            </div>
          </label>
          <label
            className={`flex items-center gap-3 rounded-lg border p-3 ${!llmAvailable ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'} ${provider === 'llm' ? 'border-accent bg-accent/10' : 'border-edge'}`}
          >
            <input type="radio" disabled={!llmAvailable} checked={provider === 'llm'} onChange={() => setProvider('llm')} />
            <div>
              <div className="text-sm font-medium">LLM — any provider via LiteLLM</div>
              <div className="text-xs text-muted">
                {llmAvailable ? 'configured via RUBRIC_LITELLM_MODEL' : 'set RUBRIC_LITELLM_MODEL to enable'}
              </div>
            </div>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between text-sm font-medium text-sub">
          <span>Confidence threshold</span>
          <span className="tabular-nums text-ink">{threshold.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={0.2}
          max={0.9}
          step={0.05}
          value={threshold}
          onChange={(e) => setThreshold(Number(e.target.value))}
          className="mt-2 w-full accent-[#7C5CFF]"
        />
        <div className="mt-2 rounded-lg border border-edge bg-raised p-3 text-xs leading-relaxed text-muted">
          Detections <span className="text-good">≥ {threshold.toFixed(2)} auto-accept</span> as draft labels ·{' '}
          <span className="text-warn">below → flagged for human review</span>
        </div>

        <button
          onClick={run}
          disabled={launching}
          className="mt-6 w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent/85 disabled:opacity-50"
        >
          {launching ? 'Starting…' : `Run on ${project.stats.unlabeled} unlabeled items`}
        </button>
      </div>
    </div>
  )
}

function BatchJobBar({ job }: { job: Job }) {
  const c = job.counts
  return (
    <div className="sticky top-0 z-30 mb-4 flex items-center gap-4 rounded-lg border border-accent/50 bg-surface px-4 py-2.5 shadow-lg">
      <span className="text-sm font-medium text-accent">✦ Auto-annotating</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
        <div className="h-full bg-accent transition-all duration-500" style={{ width: `${job.progress * 100}%` }} />
      </div>
      <span className="text-xs tabular-nums text-sub">
        {c.processed ?? 0}/{c.total ?? 0} processed · <span className="text-good">{c.auto_labeled ?? 0} auto-labeled</span> ·{' '}
        <span className="text-warn">{c.flagged ?? 0} flagged</span>
      </span>
    </div>
  )
}

export default function ProjectPage() {
  const { id } = useParams()
  const projectId = Number(id)
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'tasks'
  const [showPanel, setShowPanel] = useState(false)
  const [showOntology, setShowOntology] = useState(false)
  const [showAddTasks, setShowAddTasks] = useState(false)

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.project(projectId),
    refetchInterval: 3000,
  })
  const { data: activeJobs } = useQuery({
    queryKey: ['activeJobs', projectId],
    queryFn: () => api.projectJobs(projectId, true),
    refetchInterval: 1200,
  })
  const batchJob = activeJobs?.find((j) => j.kind === 'auto_annotate')
  const { data: tasksData } = useQuery({
    queryKey: ['tasks', projectId],
    queryFn: () => api.tasks(projectId),
    refetchInterval: batchJob ? 1000 : 5000,
  })

  if (!project) return <div className="text-muted">Loading…</div>
  const s = project.stats

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted">
            {project.modality} project · {s.total} items
          </div>
          <h1 className="mt-0.5 text-2xl font-semibold">{project.name}</h1>
          <p className="mt-1 text-sm text-muted">{project.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          {s.quality_pct != null && (
            <div className="text-right">
              <div className="text-xs text-muted">Quality</div>
              <div className="text-xl font-semibold text-good">{s.quality_pct}%</div>
            </div>
          )}
          {s.agreement_pct != null && (
            <div className="text-right">
              <div className="text-xs text-muted">Agreement</div>
              <div className="text-xl font-semibold">{s.agreement_pct}%</div>
            </div>
          )}
          <button
            onClick={() => setShowAddTasks(true)}
            className="rounded-lg border border-edge px-3 py-2 text-sm text-sub hover:border-accent hover:text-accent"
            title="Upload files (or paste text) as new tasks"
          >
            + Add tasks
          </button>
          <button
            onClick={() => setShowOntology(true)}
            className="rounded-lg border border-edge px-3 py-2 text-sm text-sub hover:border-accent hover:text-accent"
            title="Add, rename, or delete the labels annotators use"
          >
            ⚙ Ontology
          </button>
          {(project.modality === 'image' || project.modality === 'text') && (
            <button
              onClick={() => setShowPanel(true)}
              disabled={!!batchJob || s.unlabeled === 0}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent/85 disabled:opacity-40"
            >
              ✦ Auto-annotate
            </button>
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-xs text-sub">
          <span>{s.progress_pct}% annotated</span>
          <span className="text-muted">
            {s.approved} approved · {s.submitted} submitted · {s.draft} auto-labeled · {s.flagged} flagged
          </span>
        </div>
        <SegmentedProgress stats={s} />
      </div>

      <div className="mt-6 flex gap-1 border-b border-edge">
        {['tasks', 'review', 'export'].map((t) => (
          <button
            key={t}
            onClick={() => setParams({ tab: t })}
            className={`rounded-t-md px-4 py-2 text-sm capitalize ${tab === t ? 'border-b-2 border-accent font-medium text-ink' : 'text-muted hover:text-sub'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'tasks' && (
          <>
            {batchJob && <BatchJobBar job={batchJob} />}
            {tasksData?.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-edge p-16 text-center text-muted">
                <div className="text-3xl">🗂</div>
                <div className="mt-2 text-sm">No data yet — connect a source to fill this project.</div>
                <Link to="/sources" className="mt-4 inline-block rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white">
                  Connect data source
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                {tasksData?.items.map((t) => <TaskCard key={t.id} t={t} project={project} />)}
              </div>
            )}
          </>
        )}
        {tab === 'review' && <ConsensusReview project={project} />}
        {tab === 'export' && <ExportPanel project={project} />}
      </div>

      {showAddTasks && <AddTasks project={project} onClose={() => setShowAddTasks(false)} />}
      {showOntology && <OntologyEditor project={project} onClose={() => setShowOntology(false)} />}
      {showPanel && (
        <AutoAnnotatePanel
          project={project}
          onClose={() => setShowPanel(false)}
          onLaunched={() => {
            qc.invalidateQueries({ queryKey: ['activeJobs', projectId] })
            qc.invalidateQueries({ queryKey: ['tasks', projectId] })
          }}
        />
      )}
    </div>
  )
}
