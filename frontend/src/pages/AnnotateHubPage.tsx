import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Modality, Project } from '../api/types'
import { MODALITY_ICON } from '../components/icons'
import { Card, EmptyState, PageHeader, Pill, SegmentedProgress } from '../components/ui'

const MODALITIES: Modality[] = ['image', 'video', 'text', 'audio']

function ModalityTile({
  modality,
  count,
  selected,
  onSelect,
}: {
  modality: Modality
  count: number
  selected: boolean
  onSelect: () => void
}) {
  const Icon = MODALITY_ICON[modality]
  return (
    <button
      onClick={onSelect}
      disabled={count === 0}
      className={`rounded-xl border p-4 text-left transition-colors disabled:opacity-45 ${
        selected ? 'border-accent bg-accentsoft' : 'border-edge bg-surface hover:border-accent/50'
      }`}
    >
      <Icon className={`h-5 w-5 ${selected ? 'text-accentink' : 'text-muted'}`} />
      <div className="mt-3 text-sm font-semibold capitalize text-ink">{modality}</div>
      <div className="tnum mt-0.5 text-xs text-muted">
        {count} open project{count === 1 ? '' : 's'}
      </div>
    </button>
  )
}

/** Links straight to the first item still needing work, so the tile is one click from labelling. */
function ProjectCard({ p }: { p: Project }) {
  const { data: tasks } = useQuery({
    queryKey: ['tasks', p.id],
    queryFn: () => api.tasks(p.id),
    enabled: p.stats.total > 0,
  })
  const next = tasks?.items.find((t) => t.status === 'unlabeled' || t.status === 'in_progress') ?? tasks?.items[0]
  const Icon = MODALITY_ICON[p.modality]
  const done = p.stats.total - p.stats.unlabeled

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-edge bg-raised text-muted">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium leading-tight">{p.name}</div>
            <div className="truncate text-xs text-muted">{p.description || `${p.modality} project`}</div>
          </div>
        </div>
        {p.stats.quality_pct != null && <Pill tone="good">{p.stats.quality_pct.toFixed(1)}%</Pill>}
      </div>
      <div className="mt-4 flex items-baseline justify-between text-xs">
        <span className="tnum text-sub">{p.stats.unlabeled.toLocaleString()} remaining</span>
        <span className="tnum text-muted">
          {done}/{p.stats.total} items
        </span>
      </div>
      <div className="mt-1.5">
        <SegmentedProgress stats={p.stats} className="h-1.5" />
      </div>
    </>
  )

  if (!next) {
    return (
      <Card className="p-4 opacity-70">
        {body}
        <div className="mt-3 text-xs text-muted">Awaiting data</div>
      </Card>
    )
  }
  return (
    <Link
      to={`/projects/${p.id}/annotate/${next.id}`}
      className="rounded-xl border border-edge bg-surface p-4 transition-colors hover:border-accent/50"
    >
      {body}
    </Link>
  )
}

export default function AnnotateHubPage() {
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects, refetchInterval: 5000 })
  const [modality, setModality] = useState<Modality | null>(null)

  if (!projects) return <div className="text-muted">Loading…</div>

  const counts = Object.fromEntries(
    MODALITIES.map((m) => [m, projects.filter((p) => p.modality === m).length]),
  ) as Record<Modality, number>
  const shown = modality ? projects.filter((p) => p.modality === modality) : projects

  return (
    <div className="mx-auto max-w-[1554px]">
      <PageHeader title="Annotate" subtitle="The editor opens in the modality of the project you pick." />

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {MODALITIES.map((m) => (
          <ModalityTile
            key={m}
            modality={m}
            count={counts[m]}
            selected={modality === m}
            onSelect={() => setModality(modality === m ? null : m)}
          />
        ))}
      </div>

      <div className="mt-6">
        {shown.length === 0 ? (
          <EmptyState title="No projects in this modality yet" />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((p) => (
              <ProjectCard key={p.id} p={p} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
