import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { api } from '../api/client'
import { useApp } from '../store'
import { Card, PageHeader, Pill, SectionLabel } from '../components/ui'

type Tally = { submitted: number; approved: number; rejected: number; labels: number }

export default function TeamPage() {
  const { currentUser } = useApp()
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: api.users })
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects })

  const queues = useQueries({
    queries: (projects ?? []).map((p) => ({
      queryKey: ['reviewQueue', p.id],
      queryFn: () => api.reviewQueue(p.id),
    })),
  })

  // Counts come from the review queues, so they cover annotations that reached a
  // reviewer — drafts in progress are not included and no per-annotator timing is
  // stored server-side.
  const tallies = useMemo(() => {
    const by: Record<number, Tally> = {}
    for (const q of queues) {
      for (const entry of q.data ?? []) {
        for (const a of entry.annotations) {
          if (a.created_by == null) continue
          const t = (by[a.created_by] ??= { submitted: 0, approved: 0, rejected: 0, labels: 0 })
          if (a.status === 'submitted') t.submitted += 1
          if (a.status === 'approved') t.approved += 1
          if (a.status === 'rejected') t.rejected += 1
          t.labels += a.result.length
        }
      }
    }
    return by
  }, [queues])

  if (!users) return <div className="text-muted">Loading…</div>

  return (
    <div className="mx-auto max-w-[900px]">
      <PageHeader title="Team" subtitle="Accounts labelling and reviewing on this workspace." />

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        {users.map((u) => (
          <Card key={u.id} className="p-4">
            <div className="flex items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
                style={{ background: u.color }}
              >
                {u.name.charAt(0)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{u.name}</div>
                <div className="text-xs capitalize text-muted">{u.role}</div>
              </div>
            </div>
            {currentUser?.id === u.id && (
              <div className="mt-3">
                <Pill tone="good">active session</Pill>
              </div>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-8">
        <SectionLabel>Work reaching review</SectionLabel>
        <Card className="overflow-hidden">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-raised text-[11px] uppercase tracking-wider text-muted">
                <th className="py-2.5 pl-5 pr-3 text-left font-semibold">Person</th>
                <th className="px-3 py-2.5 text-right font-semibold">Submitted</th>
                <th className="px-3 py-2.5 text-right font-semibold">Approved</th>
                <th className="px-3 py-2.5 text-right font-semibold">Rejected</th>
                <th className="py-2.5 pl-3 pr-5 text-right font-semibold">Labels</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const t = tallies[u.id] ?? { submitted: 0, approved: 0, rejected: 0, labels: 0 }
                return (
                  <tr key={u.id} className="border-t border-edge">
                    <td className="py-3 pl-5 pr-3">
                      <span className="flex items-center gap-2 text-sm">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: u.color }} />
                        {u.name}
                      </span>
                    </td>
                    <td className="tnum px-3 py-3 text-right text-sm text-sub">{t.submitted}</td>
                    <td className="tnum px-3 py-3 text-right text-sm text-sub">{t.approved}</td>
                    <td className="tnum px-3 py-3 text-right text-sm text-sub">{t.rejected}</td>
                    <td className="tnum py-3 pl-3 pr-5 text-right text-sm text-sub">{t.labels.toLocaleString()}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
        <p className="mt-2.5 text-xs leading-relaxed text-muted">
          Counted from the review queues, so drafts still in progress are excluded. Time per task and rejection rate
          aren't aggregated server-side, so they aren't shown.
        </p>
      </div>
    </div>
  )
}
