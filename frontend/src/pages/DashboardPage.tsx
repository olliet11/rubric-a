import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Modality, Project } from '../api/types'
import NewProjectDialog from '../components/NewProjectDialog'
import {
  AnnotateIcon,
  ExportIcon,
  GridIcon,
  InboxIcon,
  ListIcon,
  MODALITY_ICON,
  ReviewIcon,
  SearchIcon,
  SparkIcon,
} from '../components/icons'
import {
  ActionTile,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Pill,
  ProgressLegend,
  SectionLabel,
  SegmentedProgress,
  StatTile,
  projectStatus,
} from '../components/ui'

const MODALITIES: Modality[] = ['image', 'video', 'text', 'audio']
const STATUSES = ['in progress', 'in review', 'awaiting data', 'complete']

/** 14-day throughput. The API returns one label count per day, so this is a single
    series — the per-stage split isn't stored anywhere to break it down by. */
function ThroughputChart({ data }: { data: { date: string; labels: number }[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 620
  const H = 170
  const pad = { l: 34, r: 8, t: 12, b: 22 }
  const max = Math.max(...data.map((d) => d.labels), 1)
  const innerW = W - pad.l - pad.r
  const innerH = H - pad.t - pad.b
  const bw = innerW / data.length - 5
  const y = (v: number) => pad.t + innerH * (1 - v / max)
  const ticks = [0, Math.round(max / 2), max]
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Labels created per day, last 14 days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#F1F4F6" strokeWidth="1" />
            <text x={pad.l - 8} y={y(t) + 3} textAnchor="end" fontSize="9.5" fill="#79858F" fontFamily="ui-monospace, monospace">
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + (innerW / data.length) * i + 2
          const h = Math.max(innerH * (d.labels / max), d.labels > 0 ? 2 : 0)
          return (
            <g key={d.date}>
              <rect x={x} y={y(0) - h} width={bw} height={h} rx={3} fill={hover === i ? '#528F31' : '#6EBE44'} />
              <rect
                x={x - 2}
                y={pad.t}
                width={bw + 4}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
              {i % 3 === 0 && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="9" fill="#79858F" fontFamily="ui-monospace, monospace">
                  {d.date.slice(5)}
                </text>
              )}
            </g>
          )
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#EEF1F3" strokeWidth="1" />
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-0 rounded-lg border border-edge bg-surface px-2.5 py-1.5 text-xs shadow-sm">
          <span className="tnum text-muted">{data[hover].date}</span>{' '}
          <span className="tnum font-semibold">{data[hover].labels}</span> <span className="text-muted">labels</span>
        </div>
      )}
    </div>
  )
}

function RowActions({ p }: { p: Project }) {
  const link = 'rounded-md p-1.5 text-muted transition-colors hover:bg-raised hover:text-accentink'
  return (
    <div className="flex items-center justify-end gap-0.5">
      <Link to={`/projects/${p.id}`} className={link} title="Open project">
        <AnnotateIcon />
      </Link>
      <Link to={`/projects/${p.id}?tab=review`} className={link} title="Review">
        <ReviewIcon />
      </Link>
      <Link to={`/projects/${p.id}?tab=export`} className={link} title="Export">
        <ExportIcon />
      </Link>
    </div>
  )
}

function ProjectRow({ p }: { p: Project }) {
  const Icon = MODALITY_ICON[p.modality]
  const status = projectStatus(p)
  const remaining = p.stats.unlabeled
  return (
    <tr className="border-t border-edge transition-colors hover:bg-raised/70">
      <td className="py-3 pl-5 pr-3">
        <Link to={`/projects/${p.id}`} className="text-sm font-medium text-ink hover:text-accentink">
          {p.name}
        </Link>
        {p.description && <div className="mt-0.5 truncate text-xs text-muted">{p.description}</div>}
      </td>
      <td className="px-3 py-3">
        <span className="flex items-center gap-1.5 text-xs text-sub">
          <Icon className="h-3.5 w-3.5 text-muted" />
          {p.modality}
        </span>
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2.5">
          <SegmentedProgress stats={p.stats} className="h-1.5 w-28" />
          <span className="tnum text-xs text-sub">{p.stats.progress_pct}%</span>
        </div>
      </td>
      <td className="tnum px-3 py-3 text-right text-sm text-sub">{remaining.toLocaleString()}</td>
      <td className="tnum px-3 py-3 text-right text-sm text-sub">{p.stats.labels_total.toLocaleString()}</td>
      <td className="tnum px-3 py-3 text-right text-sm text-sub">
        {p.stats.quality_pct != null ? p.stats.quality_pct.toFixed(1) : '—'}
      </td>
      <td className="px-3 py-3">
        <Pill tone={status.tone}>{status.label}</Pill>
      </td>
      <td className="py-3 pl-3 pr-4">
        <RowActions p={p} />
      </td>
    </tr>
  )
}

function ProjectCard({ p }: { p: Project }) {
  const Icon = MODALITY_ICON[p.modality]
  const status = projectStatus(p)
  return (
    <Link
      to={`/projects/${p.id}`}
      className="group rounded-xl border border-edge bg-surface p-4 transition-colors hover:border-accent/50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-edge bg-raised text-muted">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium leading-tight group-hover:text-accentink">{p.name}</div>
            <div className="text-xs capitalize text-muted">{p.modality}</div>
          </div>
        </div>
        <Pill tone={status.tone}>{status.label}</Pill>
      </div>
      <div className="mt-4 flex items-center justify-between text-xs">
        <span className="tnum text-sub">{p.stats.progress_pct}%</span>
        <span className="tnum text-muted">
          {p.stats.total - p.stats.unlabeled}/{p.stats.total} items · {p.stats.labels_total.toLocaleString()} labels
        </span>
      </div>
      <div className="mt-1.5">
        <SegmentedProgress stats={p.stats} className="h-1.5" />
      </div>
    </Link>
  )
}

export default function DashboardPage() {
  const [showNewProject, setShowNewProject] = useState(false)
  const [query, setQuery] = useState('')
  const [modality, setModality] = useState<Modality | 'all'>('all')
  const [status, setStatus] = useState('any')
  const [sort, setSort] = useState('completion')
  const [view, setView] = useState<'list' | 'grid'>('list')

  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects, refetchInterval: 4000 })
  const { data: dash } = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 8000 })
  const { data: sources } = useQuery({ queryKey: ['sources'], queryFn: api.sources })

  const totals = useMemo(() => {
    const list = projects ?? []
    return {
      unlabeled: list.reduce((n, p) => n + p.stats.unlabeled, 0),
      flagged: list.reduce((n, p) => n + p.stats.flagged, 0),
      labels: list.reduce((n, p) => n + p.stats.labels_total, 0),
      modalities: new Set(list.map((p) => p.modality)).size,
    }
  }, [projects])

  const counts = useMemo(() => {
    const by: Record<string, number> = {}
    for (const p of projects ?? []) by[p.modality] = (by[p.modality] ?? 0) + 1
    return by
  }, [projects])

  const visible = useMemo(() => {
    let list = [...(projects ?? [])]
    if (modality !== 'all') list = list.filter((p) => p.modality === modality)
    if (status !== 'any') list = list.filter((p) => projectStatus(p).label === status)
    if (query.trim()) {
      const q = query.trim().toLowerCase()
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
    }
    const by: Record<string, (a: Project, b: Project) => number> = {
      completion: (a, b) => b.stats.progress_pct - a.stats.progress_pct,
      remaining: (a, b) => b.stats.unlabeled - a.stats.unlabeled,
      labels: (a, b) => b.stats.labels_total - a.stats.labels_total,
      name: (a, b) => a.name.localeCompare(b.name),
    }
    return list.sort(by[sort])
  }, [projects, modality, status, query, sort])

  if (!projects || !dash) return <div className="text-muted">Loading…</div>

  const source = sources?.find((s) => s.status === 'connected') ?? sources?.[0]
  const chip = (on: boolean) =>
    `rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
      on ? 'border-ink bg-ink text-white' : 'border-edge bg-surface text-sub hover:border-accent hover:text-accentink'
    }`

  return (
    <div className="mx-auto max-w-[1554px]">
      <PageHeader
        title="Command centre"
        subtitle={
          <span className="tnum">
            {projects.length} projects · {totals.modalities} modalities
            {source ? ` · source ${source.name}` : ''}
          </span>
        }
        actions={
          <>
            <Button onClick={() => setShowNewProject(true)}>New project</Button>
            <Link to="/sources">
              <Button variant="primary">Connect data source</Button>
            </Link>
          </>
        }
      />

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <ActionTile
          to="/annotate"
          count={totals.unlabeled}
          label="assets unlabelled"
          tone="warn"
          icon={<InboxIcon />}
        />
        <ActionTile
          to="/review"
          count={dash.pending_review}
          label="awaiting review"
          tone="info"
          icon={<ReviewIcon />}
        />
        <ActionTile
          to="/review"
          count={totals.flagged}
          label="auto-labels flagged"
          tone="violet"
          icon={<SparkIcon />}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Labels this week" value={dash.labels_week.toLocaleString()} sub="across all projects" />
        <StatTile
          label="Avg quality"
          value={dash.avg_quality != null ? `${dash.avg_quality}%` : '—'}
          sub="verified ground-truth share"
        />
        <StatTile label="Total labels" value={totals.labels.toLocaleString()} sub="all projects" />
        <StatTile label="Active projects" value={String(dash.active_projects)} sub={`${totals.modalities} modalities`} />
      </div>

      <div className="mt-8">
        <SectionLabel>Projects</SectionLabel>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects"
              className="w-56 rounded-lg border border-edge bg-surface py-1.5 pl-8 pr-3 text-xs text-ink outline-none placeholder:text-muted focus:border-accent"
            />
          </div>
          <button onClick={() => setModality('all')} className={chip(modality === 'all')}>
            All
          </button>
          {MODALITIES.filter((m) => counts[m]).map((m) => {
            const Icon = MODALITY_ICON[m]
            return (
              <button key={m} onClick={() => setModality(m)} className={chip(modality === m)}>
                <span className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {m}
                  <span className="tnum opacity-60">{counts[m]}</span>
                </span>
              </button>
            )
          })}
        </div>

        {/* status filters get their own row — mixed in above they wrapped raggedly */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setStatus('any')} className={chip(status === 'any')}>
            Any status
          </button>
          {STATUSES.map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={chip(status === s)}>
              {s}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-lg border border-edge bg-surface px-2.5 py-1.5 text-xs text-sub outline-none focus:border-accent"
            >
              <option value="completion">Sort: completion</option>
              <option value="remaining">Sort: remaining</option>
              <option value="labels">Sort: labels</option>
              <option value="name">Sort: name</option>
            </select>
            <div className="flex overflow-hidden rounded-lg border border-edge">
              {(['list', 'grid'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  title={`${v} view`}
                  className={`p-1.5 ${view === v ? 'bg-raised text-ink' : 'bg-surface text-muted hover:text-sub'}`}
                >
                  {v === 'list' ? <ListIcon /> : <GridIcon />}
                </button>
              ))}
            </div>
          </div>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            title={projects.length === 0 ? 'No projects yet' : 'Nothing matches those filters'}
            hint={projects.length === 0 ? 'Create one to start labelling.' : undefined}
            action={
              projects.length === 0 ? (
                <Button variant="primary" onClick={() => setShowNewProject(true)}>
                  New project
                </Button>
              ) : undefined
            }
          />
        ) : view === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((p) => (
              <ProjectCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse">
                <thead>
                  <tr className="bg-raised text-[11px] uppercase tracking-wider text-muted">
                    <th className="py-2.5 pl-5 pr-3 text-left font-semibold">Project</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Modality</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Progress</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Remaining</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Labels</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Quality</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Status</th>
                    <th className="py-2.5 pl-3 pr-4" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => (
                    <ProjectRow key={p.id} p={p} />
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <div className="mt-8">
        <SectionLabel>Throughput and stage mix</SectionLabel>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <Card className="p-5 lg:col-span-3">
            <div className="mb-3 flex items-baseline gap-2">
              <span className="text-sm font-medium text-ink">Labelling throughput</span>
              <span className="text-xs text-muted">last 14 days</span>
            </div>
            <ThroughputChart data={dash.throughput} />
          </Card>
          <Card className="p-5 lg:col-span-2">
            <div className="mb-4 flex items-baseline gap-2">
              <span className="text-sm font-medium text-ink">Pipeline</span>
              <span className="tnum text-xs text-muted">{projects.length} projects</span>
            </div>
            {projects.map((p) => (
              <div key={p.id} className="mb-3.5">
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
                  <span className="truncate text-sub">{p.name}</span>
                  <span className="tnum shrink-0 text-muted">{p.stats.progress_pct}%</span>
                </div>
                <SegmentedProgress stats={p.stats} className="h-1.5" />
              </div>
            ))}
            <div className="mt-4 border-t border-edge pt-3">
              <ProgressLegend />
            </div>
          </Card>
        </div>
      </div>

      {showNewProject && <NewProjectDialog onClose={() => setShowNewProject(false)} />}
    </div>
  )
}
