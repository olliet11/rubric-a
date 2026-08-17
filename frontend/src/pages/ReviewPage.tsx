import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Project, ReviewQueueEntry } from '../api/types'
import { useApp } from '../store'
import { MODALITY_ICON } from '../components/icons'
import { Button, Card, EmptyState, PageHeader, Pill, SectionLabel } from '../components/ui'

type Entry = ReviewQueueEntry & { project: Project }

function agreementTone(score: number) {
  if (score >= 0.85) return 'good' as const
  if (score >= 0.6) return 'warn' as const
  return 'critical' as const
}

/** Small media preview with the annotation boxes drawn over it, where there are any. */
function Thumb({ e }: { e: Entry }) {
  const boxes = (e.annotations[0]?.result ?? []).filter((r) => r.type === 'rectanglelabels')
  const colorOf = (label?: string) =>
    e.project.label_config.labels.find((l) => l.name === label)?.color ?? '#7C5CFF'

  if (e.project.modality === 'image') {
    return (
      <div className="relative aspect-[16/7] overflow-hidden rounded-lg bg-canvas">
        <img src={e.data.image} loading="lazy" className="h-full w-full object-contain" />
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
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
    )
  }
  if (e.project.modality === 'text') {
    return (
      <div className="max-h-28 overflow-hidden rounded-lg border border-edge bg-raised p-3 text-xs leading-relaxed text-sub">
        {e.data.text?.slice(0, 300)}…
      </div>
    )
  }
  return (
    <div className="flex aspect-[16/5] items-center justify-center rounded-lg bg-canvas text-xs text-muted">
      {e.project.modality} · {e.meta.duration ? `${Math.round(e.meta.duration)}s` : 'media'}
    </div>
  )
}

function EntryCard({ e, onDecided }: { e: Entry; onDecided: () => void }) {
  const { currentUser } = useApp()
  const [busy, setBusy] = useState(false)
  const Icon = MODALITY_ICON[e.project.modality]
  const submitted = e.annotations.filter((a) => a.status === 'submitted')
  const key = Object.values(e.data)[0] ?? ''
  const filename = key.split('/').pop() ?? `task ${e.task_id}`

  async function decide(verdict: 'approved' | 'rejected') {
    if (!submitted[0]) return
    setBusy(true)
    try {
      await api.review(submitted[0].id, { verdict, user_id: currentUser?.id ?? 1 })
      onDecided()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="tnum text-xs text-muted">#{e.task_id}</span>
          <span className="truncate text-sm font-medium text-ink">{filename}</span>
          <Pill>
            <Icon className="h-3 w-3" />
            {e.project.modality}
          </Pill>
          {e.agreement && (
            <Pill tone={agreementTone(e.agreement.score)}>agreement {(e.agreement.score * 100).toFixed(0)}%</Pill>
          )}
        </div>
        <Link to={`/projects/${e.project.id}`} className="truncate text-xs text-muted hover:text-accentink">
          {e.project.name}
        </Link>
      </div>

      <div className="mt-3">
        <Thumb e={e} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          {e.annotations.map((a) => (
            <span key={a.id} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: a.author_color }} />
              {a.author_name}
              <span className="tnum">· {a.result.length} labels</span>
              {a.status !== 'submitted' && <span className="italic">({a.status})</span>}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {submitted.length >= 2 ? (
            <Link to={`/projects/${e.project.id}?tab=review`}>
              <Button variant="primary">Resolve disagreement</Button>
            </Link>
          ) : submitted.length === 1 ? (
            <>
              <Button variant="danger" disabled={busy} onClick={() => decide('rejected')}>
                Reject
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => decide('approved')}>
                Approve
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted">no pending submission</span>
          )}
        </div>
      </div>
    </Card>
  )
}

export default function ReviewPage() {
  const qc = useQueryClient()
  const [decisions, setDecisions] = useState(0)
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects })
  const { data: dash } = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 8000 })

  const queues = useQueries({
    queries: (projects ?? []).map((p) => ({
      queryKey: ['reviewQueue', p.id],
      queryFn: () => api.reviewQueue(p.id),
    })),
  })

  const entries = useMemo(() => {
    const out: Entry[] = []
    ;(projects ?? []).forEach((p, i) => {
      for (const e of queues[i]?.data ?? []) out.push({ ...e, project: p })
    })
    // unresolved first, then weakest agreement — the ones a reviewer should see soonest
    return out.sort(
      (a, b) =>
        Number(a.resolved) - Number(b.resolved) ||
        (a.agreement?.score ?? 1.1) - (b.agreement?.score ?? 1.1) ||
        a.task_id - b.task_id,
    )
  }, [projects, queues])

  const pending = entries.filter((e) => !e.resolved)

  if (!projects || !dash) return <div className="text-muted">Loading…</div>

  function refresh() {
    setDecisions((n) => n + 1)
    qc.invalidateQueries()
  }

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader
        title="Review queue"
        subtitle={
          <span className="tnum">
            human-in-the-loop quality gate · {pending.length} pending of {entries.length}
          </span>
        }
        actions={
          <Link to="/export">
            <Button variant="primary">Go to export</Button>
          </Link>
        }
      />

      <Card className="mt-6 flex flex-wrap items-center gap-x-10 gap-y-4 px-5 py-4">
        <div>
          <div className="text-xs text-muted">Quality score</div>
          <div className="tnum mt-1 text-2xl font-semibold text-good">
            {dash.avg_quality != null ? `${dash.avg_quality}%` : '—'}
          </div>
          <div className="mt-0.5 text-xs text-muted">verified ground-truth share</div>
        </div>
        <div className="h-10 w-px bg-edge" />
        <div>
          <div className="text-xs text-muted">Decisions this session</div>
          <div className="tnum mt-1 text-2xl font-semibold">{decisions}</div>
        </div>
        <div className="h-10 w-px bg-edge" />
        <div>
          <div className="text-xs text-muted">Pending</div>
          <div className="tnum mt-1 text-2xl font-semibold">{pending.length}</div>
        </div>
        <p className="ml-auto max-w-xs text-right text-xs leading-relaxed text-muted">
          Approving promotes an annotation to verified ground truth in every export.
        </p>
      </Card>

      <div className="mt-8">
        <SectionLabel>Pending review</SectionLabel>
        {pending.length === 0 ? (
          <EmptyState
            title="Nothing waiting on a reviewer"
            hint="Submitted annotations land here for approval or consensus."
          />
        ) : (
          <div className="space-y-3">
            {pending.map((e) => (
              <EntryCard key={`${e.project.id}-${e.task_id}`} e={e} onDecided={refresh} />
            ))}
          </div>
        )}
      </div>

      {entries.length > pending.length && (
        <div className="mt-8">
          <SectionLabel>Resolved</SectionLabel>
          <Card className="divide-y divide-edge">
            {entries
              .filter((e) => e.resolved)
              .map((e) => {
                const key = Object.values(e.data)[0] ?? ''
                return (
                  <div key={`${e.project.id}-${e.task_id}`} className="flex items-center gap-3 px-4 py-2.5 text-xs">
                    <span className="tnum text-muted">#{e.task_id}</span>
                    <span className="min-w-0 flex-1 truncate text-sub">{key.split('/').pop()}</span>
                    <span className="truncate text-muted">{e.project.name}</span>
                    <Pill tone="good">resolved</Pill>
                  </div>
                )
              })}
          </Card>
        </div>
      )}
    </div>
  )
}
