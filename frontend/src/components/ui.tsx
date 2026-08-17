/** Shared chrome: the handful of shapes every page repeats. Kept deliberately small —
    anything used once still lives inline in its page. */

import { Link } from 'react-router-dom'
import type { Project } from '../api/types'

type Tone = 'neutral' | 'good' | 'warn' | 'info' | 'violet' | 'critical'

/** Tint/ink pairs sampled from the design — flat fills, no opacity maths, so a pill
    reads the same over white cards and over the page. */
const TONE: Record<Tone, string> = {
  neutral: 'bg-raised text-sub border-edgestrong',
  good: 'bg-accentsoft text-accentink border-transparent',
  warn: 'bg-warnsoft text-warn border-transparent',
  info: 'bg-seriessoft text-seriesink border-transparent',
  violet: 'bg-violetsoft text-violet border-transparent',
  critical: 'bg-criticalsoft text-critical border-transparent',
}

export function Card({ className = '', children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`rounded-xl border border-edge bg-surface ${className}`}>
      {children}
    </div>
  )
}

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${TONE[tone]}`}>
      {children}
    </span>
  )
}

type ButtonProps = {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger'
  className?: string
} & React.ButtonHTMLAttributes<HTMLButtonElement>

const VARIANT = {
  primary: 'bg-accent text-white hover:bg-accentink border border-transparent',
  outline: 'border border-edge bg-surface text-sub hover:border-accent hover:text-accentink',
  ghost: 'border border-transparent text-sub hover:bg-raised hover:text-ink',
  danger: 'border border-critical/30 bg-surface text-critical hover:bg-critical/10',
}

export function Button({ variant = 'outline', className = '', ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-[7px] text-[13px] font-medium leading-5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT[variant]} ${className}`}
    />
  )
}

/** Big number tile. `value` is set in mono so columns of figures line up. */
export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="px-5 py-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="tnum mt-2 text-[28px] font-semibold leading-none text-ink">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </Card>
  )
}

/** Headline count that routes somewhere — the "523 assets unlabelled" row. */
export function ActionTile({
  to,
  count,
  label,
  tone,
  icon,
}: {
  to: string
  count: number
  label: string
  tone: Tone
  icon: React.ReactNode
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-xl border border-edge bg-surface px-4 py-3 transition-colors hover:border-accent/60"
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${TONE[tone]}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="tnum text-[22px] font-semibold leading-none text-ink">{count.toLocaleString()}</span>
        <span className="ml-2 text-[13px] text-sub">{label}</span>
      </span>
      <span className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent">→</span>
    </Link>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Small uppercase rule that opens a band of the page. */
export function SectionLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4 border-b border-edge pb-2.5">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{children}</span>
      {right}
    </div>
  )
}

/** approved / submitted / auto-labelled, in that order — same three hues as the chart. */
export function SegmentedProgress({ stats, className = 'h-2' }: { stats: Project['stats']; className?: string }) {
  const total = Math.max(stats.total, 1)
  const seg = (n: number) => `${(100 * n) / total}%`
  return (
    <div
      className={`flex w-full overflow-hidden rounded-full bg-edge/70 ${className}`}
      title="approved / submitted / auto-labelled"
    >
      <div className="bg-good" style={{ width: seg(stats.approved) }} />
      <div className="bg-series" style={{ width: seg(Math.max(stats.submitted + stats.reviewed - stats.approved, 0)) }} />
      <div className="bg-violet" style={{ width: seg(stats.draft) }} />
    </div>
  )
}

export function ProgressLegend() {
  return (
    <div className="flex items-center gap-4 text-[11px] text-muted">
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-good" />approved</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-series" />submitted</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet" />auto-labelled</span>
    </div>
  )
}

/** Project lifecycle state, derived from stats — there is no status column in the DB. */
export function projectStatus(p: Project): { label: string; tone: Tone } {
  if (p.stats.total === 0) return { label: 'awaiting data', tone: 'warn' }
  if (p.stats.progress_pct >= 100) return { label: 'complete', tone: 'good' }
  if (p.stats.submitted > 0) return { label: 'in review', tone: 'info' }
  return { label: 'in progress', tone: 'good' }
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string
  hint?: string
  action?: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-dashed border-edge bg-surface p-14 text-center">
      <div className="text-sm font-medium text-sub">{title}</div>
      {hint && <div className="mt-1.5 text-sm text-muted">{hint}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
