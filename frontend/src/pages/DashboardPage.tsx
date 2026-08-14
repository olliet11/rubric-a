import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Project } from '../api/types'
import NewProjectDialog from '../components/NewProjectDialog'

const MODALITY_ICON: Record<string, string> = { image: '🖼', text: '📄', video: '🎬', audio: '🎧' }

function KpiTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-edge bg-surface px-5 py-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold">{value}</div>
      {sub && <div className="mt-1 text-xs text-sub">{sub}</div>}
    </div>
  )
}

/** 14-day labeling throughput — single-series bar chart (no legend needed; title names it). */
function ThroughputChart({ data }: { data: { date: string; labels: number }[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 560
  const H = 150
  const pad = { l: 30, r: 6, t: 12, b: 20 }
  const max = Math.max(...data.map((d) => d.labels), 1)
  const innerW = W - pad.l - pad.r
  const innerH = H - pad.t - pad.b
  const bw = innerW / data.length - 2 // 2px surface gap between bars
  const y = (v: number) => pad.t + innerH * (1 - v / max)
  const ticks = [0, Math.round(max / 2), max]
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Labels created per day, last 14 days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#2c2c2a" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#898781">
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + (innerW / data.length) * i + 1
          const h = Math.max(innerH * (d.labels / max), d.labels > 0 ? 2 : 0)
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={y(0) - h}
                width={bw}
                height={h}
                rx={Math.min(4, bw / 2)}
                fill={hover === i ? '#5598e7' : '#3987e5'}
              />
              {/* square off the bottom corners so the bar anchors to the baseline */}
              {h > 4 && <rect x={x} y={y(0) - 4} width={bw} height={4} fill={hover === i ? '#5598e7' : '#3987e5'} />}
              <rect
                x={x - 1}
                y={pad.t}
                width={bw + 2}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
              {i % 2 === 0 && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="8.5" fill="#898781">
                  {d.date.slice(5)}
                </text>
              )}
            </g>
          )
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#383835" strokeWidth="1" />
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-0 rounded-md border border-edge bg-raised px-2.5 py-1.5 text-xs shadow-lg">
          <span className="text-muted">{data[hover].date}</span>{' '}
          <span className="font-semibold">{data[hover].labels} labels</span>
        </div>
      )}
    </div>
  )
}

export function SegmentedProgress({ stats }: { stats: Project['stats'] }) {
  const total = Math.max(stats.total, 1)
  const seg = (n: number) => `${(100 * n) / total}%`
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-raised" title="approved / submitted+reviewed / auto-labeled">
      <div className="bg-good" style={{ width: seg(stats.approved) }} />
      <div className="bg-series" style={{ width: seg(Math.max(stats.submitted + stats.reviewed - stats.approved, 0)) }} />
      <div className="bg-accent/70" style={{ width: seg(stats.draft) }} />
    </div>
  )
}

function ProjectCard({ p }: { p: Project }) {
  const awaiting = p.stats.total === 0
  return (
    // an empty project still opens its own page — that's where "+ Add tasks" and the
    // connect-a-source prompt live
    <Link
      to={`/projects/${p.id}`}
      className="group rounded-xl border border-edge bg-surface p-5 transition-colors hover:border-accent/60"
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">{MODALITY_ICON[p.modality]}</span>
          <div>
            <div className="font-medium leading-tight group-hover:text-accent">{p.name}</div>
            <div className="text-xs capitalize text-muted">{p.modality} project</div>
          </div>
        </div>
        {p.stats.quality_pct != null && (
          <span className="rounded-full border border-edge bg-raised px-2 py-0.5 text-xs text-sub">
            quality {p.stats.quality_pct}%
          </span>
        )}
      </div>
      <div className="mt-4">
        {awaiting ? (
          <div className="rounded-md border border-dashed border-edge px-3 py-2 text-center text-xs text-muted">
            Awaiting data — connect a source
          </div>
        ) : (
          <>
            <div className="mb-1.5 flex justify-between text-xs text-sub">
              <span>{p.stats.progress_pct}% annotated</span>
              <span className="text-muted">
                {p.stats.total - p.stats.unlabeled}/{p.stats.total} items · {p.stats.labels_total} labels
              </span>
            </div>
            <SegmentedProgress stats={p.stats} />
          </>
        )}
      </div>
    </Link>
  )
}

export default function DashboardPage() {
  const [showNewProject, setShowNewProject] = useState(false)
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects, refetchInterval: 4000 })
  const { data: dash } = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 8000 })
  if (!projects || !dash) return <div className="text-muted">Loading…</div>
  const featured = projects.filter((p) => p.featured)
  const rest = projects.filter((p) => !p.featured)
  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Good afternoon</h1>
          <p className="mt-1 text-sm text-muted">Your annotation operations at a glance.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewProject(true)}
            className="rounded-lg border border-edge px-4 py-2 text-sm text-sub hover:border-accent hover:text-accent"
            title="Create a project — pick a modality and its ontology"
          >
            + New project
          </button>
          <Link
            to="/sources"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/85"
          >
            + Connect data source
          </Link>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiTile label="Labels this week" value={String(dash.labels_week)} sub="across all projects" />
        <KpiTile
          label="Avg quality"
          value={dash.avg_quality != null ? `${dash.avg_quality}%` : '—'}
          sub="verified ground truth share"
        />
        <KpiTile label="Active projects" value={String(dash.active_projects)} sub="4 modalities" />
        <KpiTile label="Pending review" value={String(dash.pending_review)} sub="annotations in queue" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-edge bg-surface p-5 lg:col-span-3">
          <div className="mb-3 text-sm font-medium text-sub">Labeling throughput — last 14 days</div>
          <ThroughputChart data={dash.throughput} />
        </div>
        <div className="rounded-xl border border-edge bg-surface p-5 lg:col-span-2">
          <div className="mb-3 text-sm font-medium text-sub">Pipeline</div>
          {featured.slice(0, 4).map((p) => (
            <div key={p.id} className="mb-3">
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-sub">{p.name}</span>
                <span className="text-muted">{p.stats.progress_pct}%</span>
              </div>
              <SegmentedProgress stats={p.stats} />
            </div>
          ))}
          <div className="mt-4 flex items-center gap-4 text-[11px] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-good" />approved</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-series" />submitted</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent/70" />auto-labeled</span>
          </div>
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-medium uppercase tracking-wide text-muted">Active projects</h2>
      {projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-edge p-16 text-center text-muted">
          <div className="text-3xl">🗂</div>
          <div className="mt-2 text-sm">No projects yet — create one to start labeling.</div>
          <button
            onClick={() => setShowNewProject(true)}
            className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/85"
          >
            + New project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {featured.map((p) => (
            <ProjectCard key={p.id} p={p} />
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-sm font-medium uppercase tracking-wide text-muted">More projects</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {rest.map((p) => (
              <ProjectCard key={p.id} p={p} />
            ))}
          </div>
        </>
      )}

      {showNewProject && <NewProjectDialog onClose={() => setShowNewProject(false)} />}
    </div>
  )
}
