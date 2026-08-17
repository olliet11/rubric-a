import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Job, Project, TaskSummary } from '../api/types'
import { useApp } from '../store'
import AddTasks from '../components/AddTasks'
import ConsensusReview from '../components/ConsensusReview'
import ExportPanel from '../components/ExportPanel'
import OntologyEditor from '../components/OntologyEditor'
import { AudioIcon, BackIcon, CloseIcon, MODALITY_ICON, SettingsIcon, SparkIcon, UploadIcon } from '../components/icons'
import { Button, Card, EmptyState, Pill, SegmentedProgress } from '../components/ui'

function TaskCard({ t, project }: { t: TaskSummary; project: Project }) {
  const boxes = t.preview.filter((r) => r.type === 'rectanglelabels')
  const colorOf = (label?: string) => project.label_config.labels.find((l) => l.name === label)?.color ?? '#7C5CFF'
  const badge = t.auto_label ? (
    t.auto_label.flagged ? (
      <Pill tone="warn">needs review</Pill>
    ) : (
      <Pill tone="violet">
        auto{t.auto_label.min_score != null ? ` ${t.auto_label.min_score.toFixed(2)}` : ''}
      </Pill>
    )
  ) : t.status === 'unlabeled' ? (
    <Pill>unlabelled</Pill>
  ) : (
    <Pill tone={t.status === 'reviewed' ? 'good' : t.status === 'submitted' ? 'info' : 'neutral'}>
      {t.status === 'in_progress' ? 'draft' : t.status}
    </Pill>
  )

  return (
    <Link
      to={`/projects/${project.id}/annotate/${t.id}`}
      className="group overflow-hidden rounded-xl border border-edge bg-surface transition-colors hover:border-accent/50"
    >
      <div className="relative aspect-[4/3] bg-canvas">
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
          <div className="h-full w-full overflow-hidden bg-raised p-3 text-[11px] leading-relaxed text-sub">
            {t.data.text?.slice(0, 220)}…
          </div>
        )}
        {project.modality === 'audio' && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted">
            <AudioIcon className="h-7 w-7" />
            <span className="tnum text-xs">{t.meta.duration ? `${Math.round(t.meta.duration)}s` : 'audio'}</span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between px-3 py-2">
        <span className="tnum text-xs text-muted">#{t.id}</span>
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
  const llmAvailable =
    health?.models?.[`${project.modality}:llm`] === 'ready' || health?.models?.[`${project.modality}:llm`] === 'loading'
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

  const option = (on: boolean, disabled = false) =>
    `flex items-start gap-3 rounded-xl border p-3.5 ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'} ${
      on ? 'border-accent bg-accentsoft' : 'border-edge bg-surface'
    }`

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/25" onClick={onClose}>
      <div
        className="h-full w-[27rem] overflow-auto border-l border-edge bg-page p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <SparkIcon className="h-4 w-4 text-accent" />
            Auto-annotate
          </h2>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-raised hover:text-ink">
            <CloseIcon />
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">
          The model drafts labels; humans confirm the edge cases.
        </p>

        <div className="mt-6 text-xs font-semibold uppercase tracking-wider text-muted">Model</div>
        <div className="mt-2 space-y-2">
          <label className={option(provider === 'local')}>
            <input type="radio" className="mt-1 accent-[#54A24B]" checked={provider === 'local'} onChange={() => setProvider('local')} />
            <span>
              <span className="block text-sm font-medium">
                {project.modality === 'image'
                  ? 'YOLO11n — object detection'
                  : project.modality === 'text'
                    ? 'spaCy NER — entity extraction'
                    : project.modality === 'video'
                      ? 'YOLO11n + ByteTrack'
                      : 'faster-whisper'}
              </span>
              <span className="mt-0.5 block text-xs text-muted">local model · runs on this server · no data leaves</span>
            </span>
          </label>
          <label className={option(provider === 'llm', !llmAvailable)}>
            <input
              type="radio"
              className="mt-1 accent-[#54A24B]"
              disabled={!llmAvailable}
              checked={provider === 'llm'}
              onChange={() => setProvider('llm')}
            />
            <span>
              <span className="block text-sm font-medium">LLM — any provider via LiteLLM</span>
              <span className="mt-0.5 block text-xs text-muted">
                {llmAvailable ? 'configured via RUBRIC_LITELLM_MODEL' : 'set RUBRIC_LITELLM_MODEL to enable'}
              </span>
            </span>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
          <span>Confidence threshold</span>
          <span className="tnum text-sm font-semibold normal-case tracking-normal text-ink">{threshold.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={0.2}
          max={0.9}
          step={0.05}
          value={threshold}
          onChange={(e) => setThreshold(Number(e.target.value))}
          className="mt-3 w-full accent-[#54A24B]"
        />
        <div className="mt-3 rounded-xl border border-edge bg-surface p-3 text-xs leading-relaxed text-muted">
          Detections <span className="tnum text-accentink">≥ {threshold.toFixed(2)}</span> auto-accept as draft labels ·{' '}
          <span className="text-warn">below → flagged for human review</span>
        </div>

        <Button variant="primary" onClick={run} disabled={launching} className="mt-6 w-full py-2.5">
          {launching ? 'Starting…' : `Run on ${project.stats.unlabeled} unlabelled items`}
        </Button>
      </div>
    </div>
  )
}

function BatchJobBar({ job }: { job: Job }) {
  const c = job.counts
  return (
    <div className="sticky top-0 z-30 mb-4 flex items-center gap-4 rounded-xl border border-accent/40 bg-accentsoft px-4 py-2.5">
      <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-accentink">
        <SparkIcon className="h-3.5 w-3.5" />
        Auto-annotating
      </span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
        <div className="h-full bg-accent transition-all duration-500" style={{ width: `${job.progress * 100}%` }} />
      </div>
      <span className="tnum shrink-0 text-xs text-sub">
        {c.processed ?? 0}/{c.total ?? 0} · <span className="text-accentink">{c.auto_labeled ?? 0} auto</span> ·{' '}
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
  const Icon = MODALITY_ICON[project.modality]

  return (
    <div className="mx-auto max-w-[1554px]">
      <Link to="/" className="inline-flex items-center gap-1 text-xs text-muted hover:text-accentink">
        <BackIcon className="h-3.5 w-3.5" />
        Command centre
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Icon className="h-3.5 w-3.5" />
            <span className="tnum capitalize">
              {project.modality} project · {s.total} items
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{project.name}</h1>
          {project.description && <p className="mt-1 text-sm text-muted">{project.description}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-4">
          {s.quality_pct != null && (
            <div className="text-right">
              <div className="text-xs text-muted">Quality</div>
              <div className="tnum text-lg font-semibold text-good">{s.quality_pct}%</div>
            </div>
          )}
          {s.agreement_pct != null && (
            <div className="text-right">
              <div className="text-xs text-muted">Agreement</div>
              <div className="tnum text-lg font-semibold">{s.agreement_pct}%</div>
            </div>
          )}
          <Button onClick={() => setShowAddTasks(true)} title="Upload files (or paste text) as new tasks">
            <UploadIcon className="h-4 w-4" />
            Add tasks
          </Button>
          <Button onClick={() => setShowOntology(true)} title="Add, rename, or delete the labels annotators use">
            <SettingsIcon className="h-4 w-4" />
            Ontology
          </Button>
          {(project.modality === 'image' || project.modality === 'text') && (
            <Button
              variant="primary"
              onClick={() => setShowPanel(true)}
              disabled={!!batchJob || s.unlabeled === 0}
            >
              <SparkIcon className="h-4 w-4" />
              Auto-annotate
            </Button>
          )}
        </div>
      </div>

      <Card className="mt-5 px-5 py-4">
        <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs">
          <span className="tnum text-sub">{s.progress_pct}% annotated</span>
          <span className="tnum text-muted">
            {s.approved} approved · {s.submitted} submitted · {s.draft} auto-labelled · {s.flagged} flagged
          </span>
        </div>
        <SegmentedProgress stats={s} />
      </Card>

      <div className="mt-6 flex gap-6 border-b border-edge">
        {['tasks', 'review', 'export'].map((t) => (
          <button
            key={t}
            onClick={() => setParams({ tab: t })}
            className={`-mb-px border-b-2 px-0.5 pb-2.5 text-sm capitalize transition-colors ${
              tab === t ? 'border-accent font-medium text-ink' : 'border-transparent text-muted hover:text-sub'
            }`}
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
              <EmptyState
                title="No data yet"
                hint="Connect a source or upload files to fill this project."
                action={
                  <Link to="/sources">
                    <Button variant="primary">Connect data source</Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {tasksData?.items.map((t) => (
                  <TaskCard key={t.id} t={t} project={project} />
                ))}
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
