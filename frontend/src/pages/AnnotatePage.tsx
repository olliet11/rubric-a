import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Job, PredictDiagnostics, Prediction, ResultItem, TaskSummary } from '../api/types'
import { useApp } from '../store'
import ImageCanvas from '../components/editor/ImageCanvas'
import TextEditor from '../components/editor/TextEditor'
import VideoEditor from '../components/editor/VideoEditor'
import AudioEditor from '../components/editor/AudioEditor'
import OntologyEditor from '../components/OntologyEditor'
import { BackIcon, CheckIcon, CloseIcon, MODALITY_ICON, SparkIcon } from '../components/icons'
import { Button, Pill } from '../components/ui'

/** Only the keys the probes actually store, in a sensible reading order. */
const META_ORDER = ['original_width', 'original_height', 'width', 'height', 'fps', 'frame_count', 'duration']
const META_LABEL: Record<string, string> = {
  original_width: 'width',
  original_height: 'height',
  width: 'width',
  height: 'height',
  fps: 'fps',
  frame_count: 'frames',
  duration: 'duration',
}

function formatMeta(key: string, value: number) {
  if (key === 'duration') {
    const m = Math.floor(value / 60)
    const s = Math.round(value % 60)
    return `${m}:${String(s).padStart(2, '0')}`
  }
  return String(Math.round(value * 1000) / 1000)
}

function statusDot(status: string) {
  if (status === 'reviewed') return 'bg-good'
  if (status === 'submitted') return 'bg-series'
  if (status === 'in_progress') return 'bg-violet'
  return 'bg-canvasedge'
}

/** Strip of every asset in the project — the current one highlighted, each dot its state. */
function Filmstrip({
  tasks,
  currentId,
  projectId,
}: {
  tasks: TaskSummary[]
  currentId: number
  projectId: number
}) {
  const index = tasks.findIndex((t) => t.id === currentId)
  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-canvasedge bg-canvas px-4 py-2">
      <span className="shrink-0 text-[11px] uppercase tracking-wider text-muted">assets</span>
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
        {tasks.map((t) => (
          <Link
            key={t.id}
            to={`/projects/${projectId}/annotate/${t.id}`}
            title={`#${t.id} · ${t.status}`}
            className={`flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11px] transition-colors ${
              t.id === currentId ? 'bg-canvasraised text-white' : 'text-muted hover:bg-canvasraised/60 hover:text-white'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusDot(t.status)}`} />
            <span className="tnum">{t.id}</span>
          </Link>
        ))}
      </div>
      <span className="tnum shrink-0 text-[11px] text-muted">
        {index + 1} / {tasks.length}
      </span>
    </div>
  )
}

export default function AnnotatePage() {
  const { id, taskId } = useParams()
  const projectId = Number(id)
  const tid = Number(taskId)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { currentUser } = useApp()

  const { data: project } = useQuery({ queryKey: ['project', projectId], queryFn: () => api.project(projectId) })
  const { data: task } = useQuery({ queryKey: ['task', tid], queryFn: () => api.task(tid) })
  const { data: tasksData } = useQuery({ queryKey: ['tasks', projectId], queryFn: () => api.tasks(projectId) })
  const { data: health } = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 4000 })

  const [items, setItems] = useState<ResultItem[]>([])
  const [suggestions, setSuggestions] = useState<ResultItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeLabel, setActiveLabel] = useState<string>('')
  const [tool, setTool] = useState<'select' | 'draw' | 'sam'>('select')
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [showOntology, setShowOntology] = useState(false)
  const [fromPrediction, setFromPrediction] = useState<number | null>(null)
  const [diagnostics, setDiagnostics] = useState<PredictDiagnostics | null>(null)
  const loadedFor = useRef<number | null>(null)
  const startedAt = useRef(Date.now())

  const labels = project?.label_config.labels ?? []
  const colorOf = useCallback(
    (name?: string) => labels.find((l) => l.name === name)?.color ?? '#7C5CFF',
    [labels],
  )

  useEffect(() => {
    if (!task || !project || loadedFor.current === task.id) return
    loadedFor.current = task.id
    startedAt.current = Date.now()
    setDiagnostics(null)
    const mine = task.annotations.find((a) => !a.is_ground_truth && a.created_by === currentUser?.id)
    const any = mine ?? task.annotations.find((a) => !a.is_ground_truth)
    const loaded = any?.result ?? []
    setItems(loaded)
    const latestPred = task.predictions[task.predictions.length - 1]
    if (latestPred) {
      setFromPrediction(latestPred.id)
      const claimed = new Set(loaded.map((r) => r.id))
      setSuggestions(latestPred.result.filter((r) => !claimed.has(r.id)))
    } else {
      setSuggestions([])
      setFromPrediction(null)
    }
    setActiveLabel(project.label_config.labels[0]?.name ?? '')
    setSelectedId(null)
  }, [task, project, currentUser])

  // after an ontology edit, the active label may have been renamed or deleted
  useEffect(() => {
    if (labels.length && !labels.some((l) => l.name === activeLabel)) setActiveLabel(labels[0].name)
  }, [labels, activeLabel])

  // hotkeys: 1-9 labels, d draw, s sam, v select, delete removes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return
      const lb = labels.find((l) => l.hotkey === e.key)
      if (lb) setActiveLabel(lb.name)
      if (e.key === 'd') setTool('draw')
      if (e.key === 'v') setTool('select')
      if (e.key === 's' && project?.modality === 'image') setTool('sam')
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        setItems((its) => its.filter((i) => i.id !== selectedId))
        setSelectedId(null)
      }
      if (e.key === 'Escape') {
        setSelectedId(null)
        setTool('select')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [labels, selectedId, project])

  const nextTaskId = useMemo(() => {
    const list = tasksData?.items ?? []
    const idx = list.findIndex((t) => t.id === tid)
    const after = [...list.slice(idx + 1), ...list.slice(0, idx)]
    return (after.find((t) => t.status === 'unlabeled' || t.status === 'in_progress') ?? after[0])?.id
  }, [tasksData, tid])

  if (!project || !task) return <div className="p-6 text-muted">Loading…</div>

  const modelKey = `${project.modality}:local`
  const modelReady = health?.models?.[modelKey] === 'ready'
  const samReady = health?.models?.['image:sam'] === 'ready'
  const Icon = MODALITY_ICON[project.modality]
  const mediaKey = Object.values(task.data)[0] ?? ''

  async function runPredict() {
    setBusy('Suggesting…')
    setDiagnostics(null)
    try {
      const res = await api.predict(tid, 'local')
      let result: ResultItem[] = []
      let diag: PredictDiagnostics | null = null
      if ('job_id' in res || (res as any).kind) {
        const jobId = (res as any).job_id ?? (res as any).id
        // poll job to completion
        let job = res as Job
        while (job.status !== 'done') {
          await new Promise((r) => setTimeout(r, 1200))
          job = await api.job(jobId)
          setBusy(`Suggesting… ${(job.progress * 100).toFixed(0)}%`)
          if (job.status === 'error') throw new Error(job.error ?? 'job failed')
        }
        diag = job.counts?.diagnostics ?? null
        const fresh = await api.task(tid)
        const latest = fresh.predictions[fresh.predictions.length - 1]
        if (latest) {
          setFromPrediction(latest.id)
          result = latest.result
        }
      } else {
        const pred = res as Prediction
        setFromPrediction(pred.id)
        result = pred.result
        diag = pred.diagnostics ?? null
      }
      const claimed = new Set(items.map((r) => r.id))
      const fresh = result.filter((r) => !claimed.has(r.id))
      setSuggestions(fresh)
      setDiagnostics(diag)
      // an empty list looks identical to a broken model — say what the model actually saw
      if (fresh.length === 0) setToast(`No suggestions. ${diag?.notes?.join(' ') ?? ''}`.trim())
      else if (diag?.notes?.length) setToast(`${fresh.length} suggestions. ${diag.notes.join(' ')}`)
      else setToast('')
      if (fresh.length === 0 || diag?.notes?.length) setTimeout(() => setToast(''), 9000)
    } catch (e: any) {
      setToast(`⚠ ${e.message}`)
      setTimeout(() => setToast(''), 4000)
    } finally {
      setBusy(null)
    }
  }

  function acceptSuggestion(s: ResultItem) {
    setSuggestions((sug) => sug.filter((x) => x.id !== s.id))
    setItems((its) => [...its, s])
  }

  async function submit() {
    setBusy('Submitting…')
    try {
      const accepted = items.some((i) => i.score != null)
      await api.saveAnnotation(tid, {
        result: items,
        origin: accepted ? 'prediction-modified' : 'manual',
        user_id: currentUser?.id ?? 1,
        status: 'submitted',
        parent_prediction_id: accepted ? fromPrediction : null,
        lead_time_s: (Date.now() - startedAt.current) / 1000,
      })
      qc.invalidateQueries()
      setToast('Annotation submitted')
      setTimeout(() => {
        setToast('')
        if (nextTaskId && nextTaskId !== tid) navigate(`/projects/${projectId}/annotate/${nextTaskId}`)
        else navigate(`/projects/${projectId}`)
      }, 700)
    } catch (e: any) {
      setToast(`⚠ ${e.message}`)
      setTimeout(() => setToast(''), 4000)
    } finally {
      setBusy(null)
    }
  }

  const editorProps = {
    task,
    project,
    items,
    suggestions,
    selectedId,
    activeLabel,
    tool,
    colorOf,
    setItems,
    setSelectedId,
    acceptSuggestion,
  }

  const TOOLS = [
    ['select', 'Select / edit', 'v'],
    ['draw', 'Draw box', 'd'],
    ...(project.modality === 'image' ? [['sam', 'Click-to-segment', 's']] : []),
  ] as [string, string, string][]

  return (
    <div className="flex h-full flex-col">
      {/* breadcrumb */}
      <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-edge bg-surface px-5 text-sm">
        <Link
          to={`/projects/${projectId}`}
          className="rounded-md p-1.5 text-muted transition-colors hover:bg-raised hover:text-ink"
        >
          <BackIcon />
        </Link>
        <Link to="/annotate" className="text-muted hover:text-accentink">
          Annotate
        </Link>
        <span className="text-muted">/</span>
        <Link to={`/projects/${projectId}`} className="text-muted hover:text-accentink">
          {project.name}
        </Link>
        <span className="text-muted">/</span>
        <span className="truncate font-mono text-xs text-ink">{mediaKey.split('/').pop()}</span>
        {task.auto_label?.flagged && (
          <span className="ml-2">
            <Pill tone="warn">flagged for review</Pill>
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* dark working area */}
        <div className="flex min-w-0 flex-1 flex-col bg-canvas">
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-canvasedge px-4 py-2.5">
            <span className="flex items-center gap-1.5 rounded-md bg-canvasraised px-2 py-1 text-xs text-white">
              <Icon className="h-3.5 w-3.5 text-accent" />
              {project.modality}
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{mediaKey}</span>
            <button
              onClick={runPredict}
              disabled={!!busy || !modelReady}
              title={modelReady ? 'Run the local model on this item' : 'model loading…'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-canvasedge px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
            >
              <SparkIcon className="h-3.5 w-3.5" />
              {busy ?? 'Auto-label'}
            </button>
            <button
              onClick={() => {
                setItems([])
                setSelectedId(null)
              }}
              disabled={items.length === 0}
              className="rounded-lg border border-canvasedge px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-white disabled:opacity-40"
            >
              Reset
            </button>
            <button
              onClick={submit}
              disabled={!!busy || items.length === 0}
              className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-accentink disabled:opacity-40"
            >
              Submit and next
            </button>
          </div>

          <div className="flex min-h-0 flex-1">
            {(project.modality === 'image' || project.modality === 'video') && (
              <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-canvasedge py-3">
                {TOOLS.map(([key, label, hk]) => (
                  <button
                    key={key}
                    onClick={() => setTool(key as any)}
                    disabled={key === 'sam' && !samReady}
                    title={`${label} (${hk})`}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg text-[11px] font-semibold uppercase transition-colors disabled:opacity-30 ${
                      tool === key ? 'bg-accent text-white' : 'text-muted hover:bg-canvasraised hover:text-white'
                    }`}
                  >
                    {hk}
                  </button>
                ))}
              </div>
            )}
            <div className="canvas-scroll min-h-0 min-w-0 flex-1 overflow-auto p-4">
              {project.modality === 'image' && <ImageCanvas {...editorProps} />}
              {project.modality === 'text' && <TextEditor {...editorProps} />}
              {project.modality === 'video' && <VideoEditor {...editorProps} />}
              {project.modality === 'audio' && <AudioEditor {...editorProps} />}
            </div>
          </div>

          {tasksData && tasksData.items.length > 0 && (
            <Filmstrip tasks={tasksData.items} currentId={tid} projectId={projectId} />
          )}
        </div>

        {/* inspector */}
        <aside className="flex w-[320px] shrink-0 flex-col overflow-auto border-l border-edge bg-surface">
          <div className="flex items-center justify-between border-b border-edge px-4 py-3">
            <span className="text-sm font-medium">Annotations</span>
            <span className="tnum text-sm text-muted">{items.length}</span>
          </div>

          <div className="border-b border-edge px-4 py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Class</span>
              <button onClick={() => setShowOntology(true)} className="text-xs text-muted hover:text-accentink">
                edit classes
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {labels.map((l) => (
                <button
                  key={l.name}
                  onClick={() => setActiveLabel(l.name)}
                  className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors ${
                    activeLabel === l.name ? 'border-ink bg-raised font-medium text-ink' : 'border-edge text-sub hover:border-accent'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: l.color }} />
                  {l.name}
                  {l.hotkey && <span className="tnum text-[10px] text-muted">{l.hotkey}</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="border-b border-edge px-4 py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Suggestions</span>
              {suggestions.length > 1 && (
                <button
                  onClick={() => {
                    setItems((its) => [...its, ...suggestions])
                    setSuggestions([])
                  }}
                  className="text-xs font-medium text-accentink hover:underline"
                >
                  Accept all ({suggestions.length})
                </button>
              )}
            </div>
            {diagnostics?.notes?.map((note) => (
              <div
                key={note}
                className="mb-1.5 rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-2 text-[11px] leading-relaxed text-warn"
              >
                {note}
              </div>
            ))}
            {suggestions.length === 0 ? (
              <div className="text-xs text-muted">None pending — run Auto-label.</div>
            ) : (
              <div className="max-h-52 space-y-1 overflow-auto">
                {suggestions.map((s) => {
                  const label =
                    s.value.rectanglelabels?.[0] ??
                    s.value.labels?.[0] ??
                    s.value.audiolabels?.[0] ??
                    s.value.polygonlabels?.[0] ??
                    s.value.choices?.[0]
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-2 rounded-md border border-dashed border-edge px-2 py-1.5"
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorOf(label) }} />
                      <span className="min-w-0 flex-1 truncate text-xs text-sub">
                        {label}
                        {s.value.text ? ` · ${s.value.text.slice(0, 20)}` : ''}
                      </span>
                      {s.score != null && <span className="tnum text-[10px] text-muted">{s.score.toFixed(2)}</span>}
                      <button onClick={() => acceptSuggestion(s)} className="text-good hover:scale-110" title="accept">
                        <CheckIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setSuggestions((sug) => sug.filter((x) => x.id !== s.id))}
                        className="text-critical hover:scale-110"
                        title="reject"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 border-b border-edge px-4 py-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">On this asset</div>
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-edge px-3 py-6 text-center text-xs leading-relaxed text-muted">
                Nothing labelled yet. Pick a class, then draw or select on the asset. Run Auto-label for the rest.
              </p>
            ) : (
              <div className="space-y-1">
                {items.map((i) => {
                  const label =
                    i.value.rectanglelabels?.[0] ??
                    i.value.labels?.[0] ??
                    i.value.audiolabels?.[0] ??
                    i.value.polygonlabels?.[0] ??
                    i.value.choices?.[0]
                  return (
                    <div
                      key={i.id}
                      onClick={() => setSelectedId(i.id)}
                      className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 ${
                        selectedId === i.id ? 'border-accent bg-accentsoft' : 'border-edge'
                      }`}
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorOf(label) }} />
                      <span className="min-w-0 flex-1 truncate text-xs text-sub">
                        {label}
                        {i.value.text ? ` · ${i.value.text.slice(0, 20)}` : ''}
                      </span>
                      {i.score != null && <span className="tnum text-[10px] text-muted">{i.score.toFixed(2)}</span>}
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setItems((its) => its.filter((x) => x.id !== i.id))
                        }}
                        className="text-muted hover:text-critical"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="border-b border-edge px-4 py-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Asset</div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">id</dt>
                <dd className="tnum text-sub">{task.id}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">state</dt>
                <dd className="text-sub">{task.status}</dd>
              </div>
              {META_ORDER.filter((k) => task.meta[k] != null).map((k) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted">{META_LABEL[k]}</dt>
                  <dd className="tnum text-sub">{formatMeta(k, task.meta[k])}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="px-4 py-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Shortcuts</div>
            <div className="space-y-1.5 text-xs text-muted">
              <div className="flex justify-between">
                <span className="tnum rounded bg-raised px-1.5 text-ink">1–9</span>
                <span>pick class</span>
              </div>
              {(project.modality === 'image' || project.modality === 'video') && (
                <div className="flex justify-between">
                  <span className="tnum rounded bg-raised px-1.5 text-ink">v / d</span>
                  <span>select / draw</span>
                </div>
              )}
              {project.modality === 'video' && (
                <div className="flex justify-between">
                  <span className="tnum rounded bg-raised px-1.5 text-ink">, / .</span>
                  <span>step frame</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="tnum rounded bg-raised px-1.5 text-ink">del</span>
                <span>remove selected</span>
              </div>
            </div>
          </div>

          <div className="mt-auto flex gap-2 border-t border-edge px-4 py-3">
            <Button
              className="flex-1"
              onClick={() => {
                setItems([])
                setSelectedId(null)
              }}
              disabled={items.length === 0}
            >
              Clear
            </Button>
            <Button variant="primary" className="flex-1" onClick={submit} disabled={!!busy || items.length === 0}>
              Submit and next
            </Button>
          </div>
        </aside>
      </div>

      {showOntology && <OntologyEditor project={project} onClose={() => setShowOntology(false)} />}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl border border-edge bg-surface px-4 py-3 text-sm leading-relaxed shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}
