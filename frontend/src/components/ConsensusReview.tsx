import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { api } from '../api/client'
import type { Annotation, Project, ResultItem, ReviewQueueEntry } from '../api/types'
import { useApp } from '../store'

function AgreementBadge({ score }: { score: number | null }) {
  if (score == null) return <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-muted">single annotator</span>
  const pct = Math.round(score * 100)
  const cls = pct >= 85 ? 'bg-good/20 text-good' : pct >= 60 ? 'bg-warn/20 text-warn' : 'bg-critical/20 text-critical'
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${cls}`}>{pct}% agreement</span>
}

function OverlayViewer({
  entry,
  project,
  annA,
  annB,
  highlight,
}: {
  entry: ReviewQueueEntry
  project: Project
  annA: Annotation
  annB: Annotation | null
  highlight: Set<string>
}) {
  const colorOf = (label?: string) => project.label_config.labels.find((l) => l.name === label)?.color ?? '#7C5CFF'
  if (project.modality === 'image') {
    return (
      <div className="relative overflow-hidden rounded-lg border border-edge">
        <img src={entry.data.image} className="w-full" />
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          {[
            { ann: annA, dash: undefined },
            { ann: annB, dash: '1.6 1.1' },
          ].map(
            ({ ann, dash }) =>
              ann &&
              ann.result
                .filter((r) => r.type === 'rectanglelabels')
                .map((r) => (
                  <rect
                    key={`${ann.id}-${r.id}`}
                    x={r.value.x}
                    y={r.value.y}
                    width={r.value.width}
                    height={r.value.height}
                    fill={highlight.has(r.id) ? `${colorOf(r.value.rectanglelabels?.[0])}44` : 'none'}
                    stroke={colorOf(r.value.rectanglelabels?.[0])}
                    strokeWidth={highlight.has(r.id) ? 0.9 : 0.45}
                    strokeDasharray={dash}
                    vectorEffect="non-scaling-stroke"
                    className={highlight.has(r.id) ? 'animate-pulse-ring' : ''}
                  />
                )),
          )}
        </svg>
      </div>
    )
  }
  if (project.modality === 'text') {
    const renderPane = (ann: Annotation) => {
      const text = entry.data.text ?? ''
      const spans = ann.result.filter((r) => r.type === 'labels').sort((a, b) => (a.value.start ?? 0) - (b.value.start ?? 0))
      const out: React.ReactNode[] = []
      let cur = 0
      spans.forEach((s, k) => {
        const st = s.value.start ?? 0
        const en = s.value.end ?? 0
        if (st > cur) out.push(<span key={`t${k}`}>{text.slice(cur, st)}</span>)
        out.push(
          <mark
            key={s.id}
            className={`rounded-sm px-0.5 text-ink ${highlight.has(s.id) ? 'animate-pulse-ring' : ''}`}
            style={{ background: `${colorOf(s.value.labels?.[0])}55` }}
          >
            {text.slice(st, en)}
            <sup className="ml-0.5 rounded-sm px-1 text-[9px] font-semibold text-white" style={{ background: colorOf(s.value.labels?.[0]) }}>
              {s.value.labels?.[0]}
            </sup>
          </mark>,
        )
        cur = en
      })
      out.push(<span key="tail">{text.slice(cur)}</span>)
      return out
    }
    return (
      <div className="space-y-3">
        {[annA, annB].filter(Boolean).map((ann) => (
          <div key={ann!.id} className="rounded-lg border border-edge bg-surface p-4 text-sm leading-relaxed text-sub">
            <div className="mb-2 flex items-center gap-2 text-xs">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: ann!.author_color }} />
              <span className="font-medium text-ink">{ann!.author_name}</span>
              <span className="text-muted">{ann!.result.length} spans</span>
            </div>
            {renderPane(ann!)}
          </div>
        ))}
      </div>
    )
  }
  // video/audio fallback: side-by-side result lists
  return (
    <div className="grid grid-cols-2 gap-3">
      {[annA, annB].filter(Boolean).map((ann) => (
        <div key={ann!.id} className="rounded-lg border border-edge bg-surface p-4 text-xs text-sub">
          <div className="mb-2 font-medium text-ink">{ann!.author_name}</div>
          {ann!.result.map((r) => (
            <div key={r.id} className="mb-1 truncate">
              {(r.value.labels ?? r.value.audiolabels ?? []).join(', ')}
              {r.value.text ? ` — “${r.value.text.slice(0, 40)}”` : ''}
              {r.value.start != null ? ` (${Number(r.value.start).toFixed(1)}–${Number(r.value.end).toFixed(1)})` : ''}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export default function ConsensusReview({ project }: { project: Project }) {
  const qc = useQueryClient()
  const { currentUser } = useApp()
  const { data: queue } = useQuery({
    queryKey: ['reviewQueue', project.id],
    queryFn: () => api.reviewQueue(project.id),
    refetchInterval: 4000,
  })
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null)
  const [highlight, setHighlight] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState('')

  const open = queue?.filter((e) => !e.resolved) ?? []
  const entry = queue?.find((e) => e.task_id === activeTaskId) ?? open[0]

  const submitted = entry?.annotations.filter((a) => a.status === 'submitted') ?? []
  const annA = submitted[0] ?? entry?.annotations[0]
  const annB = submitted[1] ?? null
  const detail = entry?.agreement?.detail

  const mergeResult = useMemo<ResultItem[]>(() => {
    if (!annA) return []
    if (!annB || !detail) return annA.result
    const byId = (ann: Annotation) => Object.fromEntries(ann.result.map((r) => [r.id, r]))
    const aMap = byId(annA)
    const bMap = byId(annB)
    const merged: ResultItem[] = []
    for (const m of detail.matches) if (aMap[m.a_id]) merged.push(aMap[m.a_id])
    for (const c of detail.label_conflicts) if (aMap[c.a_id]) merged.push(aMap[c.a_id])
    for (const id of detail.only_a) if (aMap[id]) merged.push(aMap[id])
    for (const id of detail.only_b) if (bMap[id]) merged.push(bMap[id])
    // spans/segments path (no matches computed per-item): fall back to union by id
    if (!merged.length) return annA.result
    return merged
  }, [annA, annB, detail])

  async function resolve(kind: 'a' | 'b' | 'merge') {
    if (!entry || !annA) return
    const result = kind === 'a' ? annA.result : kind === 'b' && annB ? annB.result : mergeResult
    const decisions: Record<string, string> = {}
    if (annB) {
      decisions[String(annA.id)] = kind === 'b' ? 'rejected' : 'approved'
      decisions[String(annB.id)] = kind === 'a' ? 'rejected' : 'approved'
    } else {
      decisions[String(annA.id)] = 'approved'
    }
    await api.consensus(entry.task_id, {
      result,
      source_annotation_ids: [annA.id, ...(annB ? [annB.id] : [])],
      decisions,
      user_id: currentUser?.id ?? 3,
    })
    setToast('✅ Consensus saved — quality updated')
    setTimeout(() => setToast(''), 2500)
    setActiveTaskId(null)
    qc.invalidateQueries()
  }

  async function simpleReview(verdict: 'approved' | 'rejected') {
    if (!annA) return
    await api.review(annA.id, { verdict, user_id: currentUser?.id ?? 3 })
    setToast(verdict === 'approved' ? '✅ Approved' : '✕ Rejected — sent back')
    setTimeout(() => setToast(''), 2500)
    setActiveTaskId(null)
    qc.invalidateQueries()
  }

  if (!queue) return <div className="text-muted">Loading…</div>
  if (!queue.length)
    return <div className="rounded-xl border border-dashed border-edge p-12 text-center text-sm text-muted">Nothing to review yet.</div>

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* queue */}
      <div className="space-y-2">
        <div className="text-xs font-medium uppercase tracking-wide text-muted">
          Review queue · {open.length} open
        </div>
        {queue.map((e) => (
          <button
            key={e.task_id}
            onClick={() => setActiveTaskId(e.task_id)}
            className={`flex w-full items-center justify-between rounded-lg border p-3 text-left ${entry?.task_id === e.task_id ? 'border-accent bg-accent/10' : 'border-edge bg-surface hover:border-accent/50'} ${e.resolved ? 'opacity-50' : ''}`}
          >
            <div>
              <div className="text-sm">Task #{e.task_id}</div>
              <div className="text-[11px] text-muted">
                {e.annotations.map((a) => a.author_name).join(' · ')}
                {e.resolved && ' · resolved'}
              </div>
            </div>
            <AgreementBadge score={e.agreement?.score ?? null} />
          </button>
        ))}
      </div>

      {/* viewer */}
      <div className="lg:col-span-2">
        {entry && annA ? (
          <>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3 text-sm">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-5" style={{ background: annA.author_color }} />
                  {annA.author_name}
                </span>
                {annB && (
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-5 border-b-2 border-dashed" style={{ borderColor: annB.author_color }} />
                    {annB.author_name}
                  </span>
                )}
              </div>
              <AgreementBadge score={entry.agreement?.score ?? null} />
            </div>

            <OverlayViewer entry={entry} project={project} annA={annA} annB={annB} highlight={highlight} />

            {detail && annB && (
              <div className="mt-3 rounded-lg border border-edge bg-surface p-3">
                <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Disagreements</div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {detail.only_a.map((id) => (
                    <span
                      key={id}
                      onMouseEnter={() => setHighlight(new Set([id]))}
                      onMouseLeave={() => setHighlight(new Set())}
                      className="cursor-default rounded-md border border-warn/50 px-2 py-1 text-warn"
                    >
                      only {annA.author_name?.split(' ')[0]}
                    </span>
                  ))}
                  {detail.only_b.map((id) => (
                    <span
                      key={id}
                      onMouseEnter={() => setHighlight(new Set([id]))}
                      onMouseLeave={() => setHighlight(new Set())}
                      className="cursor-default rounded-md border border-warn/50 px-2 py-1 text-warn"
                    >
                      only {annB.author_name?.split(' ')[0]}
                    </span>
                  ))}
                  {detail.label_conflicts.map((c) => (
                    <span
                      key={c.a_id}
                      onMouseEnter={() => setHighlight(new Set([c.a_id, c.b_id]))}
                      onMouseLeave={() => setHighlight(new Set())}
                      className="cursor-default rounded-md border border-critical/50 px-2 py-1 text-critical"
                    >
                      label conflict: {c.a_labels?.join('/')} vs {c.b_labels?.join('/')}
                    </span>
                  ))}
                  {!detail.only_a.length && !detail.only_b.length && !detail.label_conflicts.length && (
                    <span className="text-muted">geometry differences only ({detail.matches.length} matched pairs)</span>
                  )}
                </div>
              </div>
            )}

            <div className="mt-4 flex gap-2">
              {annB ? (
                <>
                  <button onClick={() => resolve('a')} className="rounded-lg border border-edge bg-surface px-4 py-2 text-sm hover:border-accent">
                    Accept {annA.author_name?.split(' ')[0]}'s
                  </button>
                  <button onClick={() => resolve('b')} className="rounded-lg border border-edge bg-surface px-4 py-2 text-sm hover:border-accent">
                    Accept {annB.author_name?.split(' ')[0]}'s
                  </button>
                  <button onClick={() => resolve('merge')} className="rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent/85">
                    ⚖ Merge as consensus ({mergeResult.length} labels)
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => simpleReview('approved')} className="rounded-lg bg-good/90 px-5 py-2 text-sm font-semibold text-white hover:bg-good">
                    ✓ Approve
                  </button>
                  <button onClick={() => simpleReview('rejected')} className="rounded-lg border border-critical/60 px-5 py-2 text-sm font-semibold text-critical hover:bg-critical/10">
                    ✕ Reject
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-edge p-12 text-center text-sm text-muted">
            Queue clear — every disagreement resolved. 🎉
          </div>
        )}
      </div>

      {toast && <div className="fixed bottom-6 right-6 z-50 rounded-lg border border-edge bg-surface px-4 py-3 text-sm shadow-xl">{toast}</div>}
    </div>
  )
}
