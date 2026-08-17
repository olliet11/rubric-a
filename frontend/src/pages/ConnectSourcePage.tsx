import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { DataSource } from '../api/types'
import { CheckIcon, CloudIcon, MODALITY_ICON, SourceIcon, UploadIcon } from '../components/icons'
import { Button, Card, PageHeader, Pill, SectionLabel } from '../components/ui'

const TYPE_LABEL: Record<string, string> = { image: 'Images', text: 'Text docs', video: 'Video', audio: 'Audio' }

function human(bytes: number) {
  if (bytes === 0) return '—'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const OTHER_SOURCES = [
  { name: 'Google Cloud Storage', Icon: CloudIcon },
  { name: 'Azure Blob', Icon: CloudIcon },
  { name: 'Local upload', Icon: UploadIcon },
]

export default function ConnectSourcePage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [connecting, setConnecting] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importing, setImporting] = useState(false)
  const [toast, setToast] = useState('')

  const { data: sources } = useQuery({
    queryKey: ['sources'],
    queryFn: api.sources,
    refetchInterval: connecting ? 700 : 5000,
  })
  const source: DataSource | undefined = sources?.[0]
  const active = source && (connecting || source.status !== 'disconnected')

  const { data: filesData } = useQuery({
    queryKey: ['sourceFiles', source?.id],
    queryFn: () => api.sourceFiles(source!.id),
    enabled: !!source && !!active,
    refetchInterval: source?.status === 'connecting' || connecting ? 500 : false,
  })

  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects })
  const [mappings, setMappings] = useState<Record<string, number>>({})

  const defaults = useMemo(() => {
    if (!projects) return {}
    const byType: Record<string, number> = {}
    for (const t of ['image', 'text', 'video', 'audio']) {
      const candidates = projects.filter((p) => p.modality === t)
      if (!candidates.length) continue
      candidates.sort((a, b) => a.stats.total - b.stats.total) // fewest tasks first → hero
      byType[t] = candidates[0].id
    }
    return byType
  }, [projects])

  const counts = filesData?.counts_by_type ?? source?.counts_by_type
  const revealedTotal = Object.values(counts?.revealed ?? {}).reduce((a, b) => a + b, 0)
  const grandTotal = Object.values(counts?.total ?? {}).reduce((a, b) => a + b, 0)
  const typesPresent = Object.keys(counts?.total ?? {})

  async function connect() {
    if (!source) return
    setConnecting(true)
    await api.connectSource(source.id)
    qc.invalidateQueries({ queryKey: ['sources'] })
  }

  async function doImport() {
    if (!source) return
    setImporting(true)
    const body = typesPresent
      .filter((t) => mappings[t] ?? defaults[t])
      .map((t) => ({ media_type: t, project_id: mappings[t] ?? defaults[t] }))
    const res = await api.importSource(source.id, body)
    const n = Object.values(res.created).reduce((a, b) => a + b, 0)
    setToast(`${n} files imported into ${body.length} projects`)
    qc.invalidateQueries({ queryKey: ['projects'] })
    setImporting(false)
    setShowImport(false)
    const heroId = mappings['image'] ?? defaults['image']
    setTimeout(() => navigate(heroId ? `/projects/${heroId}` : '/'), 900)
  }

  if (!source) return <div className="text-muted">Loading…</div>

  const statusTone = source.status === 'connected' ? 'good' : source.status === 'connecting' ? 'warn' : 'neutral'

  return (
    <div className="mx-auto max-w-[1554px]">
      <PageHeader
        title="Connect a data source"
        subtitle="Rubric A ingests from where your data already lives."
      />

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button className="rounded-xl border-2 border-accent bg-accentsoft p-4 text-left">
          <SourceIcon className="h-5 w-5 text-accentink" />
          <div className="mt-3 text-sm font-semibold text-ink">Amazon S3</div>
          <div className="text-xs text-muted">bucket sync</div>
        </button>
        {OTHER_SOURCES.map(({ name, Icon }) => (
          <div key={name} className="cursor-not-allowed rounded-xl border border-edge bg-surface p-4 opacity-55">
            <Icon className="h-5 w-5 text-muted" />
            <div className="mt-3 text-sm font-medium text-sub">{name}</div>
            <div className="text-xs text-muted">coming soon</div>
          </div>
        ))}
      </div>

      <Card className="mt-4 p-5">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium">S3 credentials</div>
          <Pill tone={statusTone}>
            {source.status === 'connected' && <CheckIcon className="h-3 w-3" />}
            {source.status}
          </Pill>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {[
            ['Bucket', source.config.bucket],
            ['Region', source.config.region],
            ['Prefix', source.config.prefix],
            ['Access key', source.config.access_key_id],
          ].map(([k, v]) => (
            <label key={k} className="block">
              <span className="text-xs text-muted">{k}</span>
              <input
                readOnly
                value={v}
                className="mt-1.5 w-full rounded-lg border border-edge bg-raised px-3 py-2 font-mono text-xs text-sub outline-none"
              />
            </label>
          ))}
          <label className="block md:col-span-2">
            <span className="text-xs text-muted">Secret access key</span>
            <input
              readOnly
              value={source.config.secret_masked}
              className="mt-1.5 w-full rounded-lg border border-edge bg-raised px-3 py-2 font-mono text-xs text-sub outline-none"
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant={source.status === 'disconnected' ? 'primary' : 'outline'}
            onClick={connect}
            disabled={source.status !== 'disconnected'}
          >
            {source.status === 'disconnected' ? 'Test connection' : source.status === 'connecting' ? 'Connecting…' : 'Connected'}
          </Button>
          {source.status === 'connected' && (
            <Button variant="primary" onClick={() => setShowImport(true)}>
              Import to projects
            </Button>
          )}
          {source.status !== 'disconnected' && (
            <Button
              variant="ghost"
              className="ml-auto text-xs"
              onClick={async () => {
                await api.resetSource(source.id)
                setConnecting(false)
                qc.invalidateQueries()
              }}
            >
              Reset demo
            </Button>
          )}
        </div>
      </Card>

      {active && (
        <div className="mt-8">
          <SectionLabel
            right={
              <span className="tnum text-xs text-muted">
                {revealedTotal}/{grandTotal} objects
              </span>
            }
          >
            {source.status === 'connecting' ? 'Streaming files in' : 'Objects discovered'}
          </SectionLabel>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {typesPresent.map((t) => {
              const Icon = MODALITY_ICON[t]
              return (
                <Card key={t} className="px-4 py-3.5">
                  <div className="flex items-center gap-1.5 text-xs text-muted">
                    {Icon && <Icon className="h-3.5 w-3.5" />}
                    {TYPE_LABEL[t] ?? t}
                  </div>
                  <div className="tnum mt-1 text-2xl font-semibold">{counts?.revealed?.[t] ?? 0}</div>
                </Card>
              )
            })}
          </div>

          <Card className="mt-3 overflow-hidden">
            <div className="max-h-80 overflow-auto">
              <table className="w-full">
                <tbody>
                  {(filesData?.items ?? []).map((f) => {
                    const Icon = MODALITY_ICON[f.media_type]
                    return (
                      <tr key={f.id} className="animate-slide-in border-b border-edge last:border-0">
                        <td className="py-2 pl-4 pr-1 text-muted">{Icon && <Icon className="h-3.5 w-3.5" />}</td>
                        <td className="px-2 py-2 font-mono text-xs text-sub">{f.key}</td>
                        <td className="tnum px-3 py-2 text-right text-xs text-muted">{human(f.size_bytes)}</td>
                        <td className="py-2 pl-3 pr-4 text-right">
                          {f.imported_task_id ? <Pill tone="good">imported</Pill> : <Pill>new</Pill>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {showImport && projects && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4" onClick={() => setShowImport(false)}>
          <Card className="w-[28rem] p-5" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
            <div className="text-sm font-medium">Import to projects</div>
            <p className="mt-1 text-xs text-muted">Map each file type to a target project.</p>
            <div className="mt-4 space-y-3">
              {typesPresent.map((t) => {
                const Icon = MODALITY_ICON[t]
                return (
                  <label key={t} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-1.5 text-sub">
                      {Icon && <Icon className="h-3.5 w-3.5 text-muted" />}
                      {TYPE_LABEL[t] ?? t} <span className="tnum text-muted">({counts?.total?.[t] ?? 0})</span>
                    </span>
                    <select
                      className="rounded-lg border border-edge bg-surface px-2 py-1.5 text-xs outline-none focus:border-accent"
                      value={mappings[t] ?? defaults[t] ?? ''}
                      onChange={(e) => setMappings((m) => ({ ...m, [t]: Number(e.target.value) }))}
                    >
                      {projects
                        .filter((p) => p.modality === t)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )
              })}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button onClick={() => setShowImport(false)}>Cancel</Button>
              <Button variant="primary" onClick={doImport} disabled={importing}>
                {importing ? 'Importing…' : 'Import'}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border border-accent/30 bg-surface px-4 py-3 text-sm shadow-lg">
          <CheckIcon className="h-4 w-4 text-accent" />
          {toast}
        </div>
      )}
    </div>
  )
}
