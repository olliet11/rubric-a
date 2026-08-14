import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Job, PredictDiagnostics, Prediction, ResultItem } from '../api/types'
import { useApp } from '../store'
import ImageCanvas from '../components/editor/ImageCanvas'
import TextEditor from '../components/editor/TextEditor'
import VideoEditor from '../components/editor/VideoEditor'
import AudioEditor from '../components/editor/AudioEditor'
import OntologyEditor from '../components/OntologyEditor'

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
      if (fresh.length === 0) setToast(`✦ No suggestions. ${diag?.notes?.join(' ') ?? ''}`.trim())
      else if (diag?.notes?.length) setToast(`✦ ${fresh.length} suggestions. ${diag.notes.join(' ')}`)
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
      setToast('✅ Annotation submitted')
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

  return (
    <div className="flex h-full">
      {/* ontology panel */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-edge bg-surface p-4">
        <Link to={`/projects/${projectId}`} className="text-xs text-muted hover:text-sub">
          ← {project.name}
        </Link>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Ontology</span>
          <button onClick={() => setShowOntology(true)} className="text-xs text-muted hover:text-accent" title="Edit ontology">
            ⚙ edit
          </button>
        </div>
        <div className="mt-2 space-y-1">
          {labels.map((l) => (
            <button
              key={l.name}
              onClick={() => setActiveLabel(l.name)}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm ${activeLabel === l.name ? 'bg-raised ring-1 ring-accent/60' : 'hover:bg-raised/60'}`}
            >
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm" style={{ background: l.color }} />
                {l.name}
              </span>
              {l.hotkey && <kbd className="rounded bg-page px-1.5 text-[10px] text-muted">{l.hotkey}</kbd>}
            </button>
          ))}
        </div>
        {(project.modality === 'image' || project.modality === 'video') && (
          <>
            <div className="mt-5 text-xs font-medium uppercase tracking-wide text-muted">Tools</div>
            <div className="mt-2 space-y-1">
              {(
                [
                  ['select', 'Select / edit', 'v'],
                  ['draw', 'Draw box', 'd'],
                  ...(project.modality === 'image' ? [['sam', 'SAM click-to-segment', 's']] : []),
                ] as [string, string, string][]
              ).map(([key, label, hk]) => (
                <button
                  key={key}
                  onClick={() => setTool(key as any)}
                  disabled={key === 'sam' && !samReady}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm disabled:opacity-40 ${tool === key ? 'bg-raised ring-1 ring-accent/60' : 'hover:bg-raised/60'}`}
                >
                  {label}
                  <kbd className="rounded bg-page px-1.5 text-[10px] text-muted">{hk}</kbd>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="mt-auto text-[11px] leading-relaxed text-muted">{project.guidelines}</div>
      </aside>

      {/* canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-edge bg-surface px-4 py-2">
          <div className="text-sm text-sub">
            Task <span className="font-medium text-ink">#{task.id}</span>
            {task.auto_label?.flagged && <span className="ml-2 rounded-full bg-warn/20 px-2 py-0.5 text-[11px] text-warn">⚠ flagged for review</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={runPredict}
              disabled={!!busy || !modelReady}
              className="rounded-lg border border-accent px-3 py-1.5 text-sm font-medium text-accent hover:bg-accent/10 disabled:opacity-40"
              title={modelReady ? 'Run the local model on this item' : 'model loading…'}
            >
              {busy ?? '✦ AI assist'}
            </button>
            <button
              onClick={submit}
              disabled={!!busy || items.length === 0}
              className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-white hover:bg-accent/85 disabled:opacity-40"
            >
              Submit ({items.length})
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-page p-4">
          {project.modality === 'image' && <ImageCanvas {...editorProps} />}
          {project.modality === 'text' && <TextEditor {...editorProps} />}
          {project.modality === 'video' && <VideoEditor {...editorProps} />}
          {project.modality === 'audio' && <AudioEditor {...editorProps} />}
        </div>
      </div>

      {/* right panel: annotations + suggestions */}
      <aside className="flex w-72 shrink-0 flex-col border-l border-edge bg-surface">
        <div className="border-b border-edge p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">Suggestions</span>
            {suggestions.length > 1 && (
              <button
                onClick={() => {
                  setItems((its) => [...its, ...suggestions])
                  setSuggestions([])
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                Accept all ({suggestions.length})
              </button>
            )}
          </div>
          <div className="mt-2 max-h-64 space-y-1.5 overflow-auto">
            {suggestions.length === 0 && <div className="text-xs text-muted">No pending suggestions — hit ✦ AI assist.</div>}
            {diagnostics?.notes?.map((note) => (
              <div key={note} className="rounded-md border border-warn/40 bg-warn/10 px-2 py-1.5 text-[11px] leading-relaxed text-warn">
                {note}
              </div>
            ))}
            {suggestions.map((s) => {
              const label =
                s.value.rectanglelabels?.[0] ?? s.value.labels?.[0] ?? s.value.audiolabels?.[0] ?? s.value.polygonlabels?.[0] ?? s.value.choices?.[0]
              return (
                <div key={s.id} className="flex items-center gap-2 rounded-md border border-dashed border-edge px-2 py-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorOf(label) }} />
                  <span className="min-w-0 flex-1 truncate text-xs text-sub">
                    {label}
                    {s.value.text ? ` · “${s.value.text.slice(0, 24)}”` : ''}
                  </span>
                  {s.score != null && <span className="text-[10px] tabular-nums text-muted">{s.score.toFixed(2)}</span>}
                  <button onClick={() => acceptSuggestion(s)} className="text-good hover:scale-110" title="accept">✓</button>
                  <button
                    onClick={() => setSuggestions((sug) => sug.filter((x) => x.id !== s.id))}
                    className="text-critical hover:scale-110"
                    title="reject"
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Annotations ({items.length})</span>
          <div className="mt-2 space-y-1.5">
            {items.map((i) => {
              const label =
                i.value.rectanglelabels?.[0] ?? i.value.labels?.[0] ?? i.value.audiolabels?.[0] ?? i.value.polygonlabels?.[0] ?? i.value.choices?.[0]
              return (
                <div
                  key={i.id}
                  onClick={() => setSelectedId(i.id)}
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 ${selectedId === i.id ? 'border-accent bg-accent/10' : 'border-edge'}`}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorOf(label) }} />
                  <span className="min-w-0 flex-1 truncate text-xs text-sub">
                    {label}
                    {i.value.text ? ` · “${i.value.text.slice(0, 24)}”` : ''}
                  </span>
                  {i.score != null && <span className="rounded bg-raised px-1 text-[10px] tabular-nums text-muted">✦{i.score.toFixed(2)}</span>}
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setItems((its) => its.filter((x) => x.id !== i.id))
                    }}
                    className="text-muted hover:text-critical"
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </aside>

      {showOntology && <OntologyEditor project={project} onClose={() => setShowOntology(false)} />}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-lg border border-edge bg-surface px-4 py-3 text-sm leading-relaxed shadow-xl">
          {toast}
        </div>
      )}
    </div>
  )
}
