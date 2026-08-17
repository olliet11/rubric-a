import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import ExportPanel from '../components/ExportPanel'
import { MODALITY_ICON } from '../components/icons'
import { Card, EmptyState, PageHeader, Pill, SectionLabel } from '../components/ui'

export default function ExportPage() {
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects, refetchInterval: 8000 })
  const [selectedId, setSelectedId] = useState<number | null>(null)

  if (!projects) return <div className="text-muted">Loading…</div>
  const exportable = projects.filter((p) => p.stats.total > 0)
  const selected = exportable.find((p) => p.id === selectedId) ?? exportable[0]

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader
        title="Export"
        subtitle="Ground truth and approved annotations, in training-ready formats."
      />

      {exportable.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Nothing to export yet" hint="Projects appear here once they hold tasks." />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[300px_1fr]">
          <div>
            <SectionLabel>Project</SectionLabel>
            <Card className="divide-y divide-edge overflow-hidden">
              {exportable.map((p) => {
                const Icon = MODALITY_ICON[p.modality]
                const on = selected?.id === p.id
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    className={`flex w-full items-center gap-2.5 px-4 py-3 text-left transition-colors ${
                      on ? 'bg-accentsoft' : 'hover:bg-raised'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${on ? 'text-accentink' : 'text-muted'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${on ? 'font-medium text-accentink' : 'text-ink'}`}>
                        {p.name}
                      </span>
                      <span className="tnum block text-xs text-muted">
                        {p.stats.approved} verified · {p.stats.labels_total.toLocaleString()} labels
                      </span>
                    </span>
                  </button>
                )
              })}
            </Card>
          </div>

          {selected && (
            <div>
              <SectionLabel right={<Pill tone="good">{selected.modality}</Pill>}>{selected.name}</SectionLabel>
              <ExportPanel project={selected} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
