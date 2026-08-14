import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { DataSource } from '../api/types'

const TYPE_LABEL: Record<string, string> = { image: 'Images', text: 'Text docs', video: 'Video', audio: 'Audio' }
const TYPE_ICON: Record<string, string> = { image: '🖼', text: '📄', video: '🎬', audio: '🎧' }

function human(bytes: number) {
  if (bytes === 0) return '—'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function ConnectSourcePage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [connecting, setConnecting] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importing, setImporting] = useState(false)
  const [toast, setToast] = useState('')

  const { data: sources } = useQuery({ queryKey: ['sources'], queryFn: api.sources, refetchInterval: connecting ? 700 : 5000 })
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

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold">Connect a data source</h1>
      <p className="mt-1 text-sm text-muted">Rubric ingests from where your data already lives.</p>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <button className="rounded-xl border border-accent bg-surface p-4 text-left ring-1 ring-accent/40">
          <div className="text-2xl">🪣</div>
          <div className="mt-2 text-sm font-medium">Amazon S3</div>
          <div className="text-xs text-muted">bucket sync</div>
        </button>
        {[
          ['☁️', 'Google Cloud Storage'],
          ['🔷', 'Azure Blob'],
          ['💻', 'Local upload'],
        ].map(([icon, name]) => (
          <div key={name} className="cursor-not-allowed rounded-xl border border-edge bg-surface p-4 opacity-40">
            <div className="text-2xl">{icon}</div>
            <div className="mt-2 text-sm font-medium">{name}</div>
            <div className="text-xs text-muted">coming soon</div>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-xl border border-edge bg-surface p-5">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium">S3 credentials</div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs ${
              source.status === 'connected'
                ? 'bg-good/15 text-good'
                : source.status === 'connecting'
                  ? 'bg-warn/15 text-warn'
                  : 'bg-raised text-muted'
            }`}
          >
            {source.status}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          {[
            ['Bucket', source.config.bucket],
            ['Region', source.config.region],
            ['Prefix', source.config.prefix],
            ['Access key', source.config.access_key_id],
          ].map(([k, v]) => (
            <label key={k} className="block">
              <span className="text-xs text-muted">{k}</span>
              <input readOnly value={v} className="mt-1 w-full rounded-md border border-edge bg-raised px-3 py-2 text-sm text-sub outline-none" />
            </label>
          ))}
          <label className="col-span-2 block">
            <span className="text-xs text-muted">Secret access key</span>
            <input readOnly value={source.config.secret_masked} className="mt-1 w-full rounded-md border border-edge bg-raised px-3 py-2 text-sm text-sub outline-none" />
          </label>
        </div>
        <div className="mt-4 flex gap-2">
          <button
            onClick={connect}
            disabled={source.status !== 'disconnected'}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/85 disabled:opacity-40"
          >
            {source.status === 'disconnected' ? 'Connect' : source.status === 'connecting' ? 'Connecting…' : 'Connected'}
          </button>
          {source.status === 'connected' && (
            <button
              onClick={() => setShowImport(true)}
              className="rounded-lg border border-accent px-4 py-2 text-sm font-medium text-accent hover:bg-accent/10"
            >
              Import to projects →
            </button>
          )}
          {source.status !== 'disconnected' && (
            <button
              onClick={async () => {
                await api.resetSource(source.id)
                setConnecting(false)
                qc.invalidateQueries()
              }}
              className="ml-auto rounded-lg border border-edge px-3 py-2 text-xs text-muted hover:text-sub"
            >
              Reset demo
            </button>
          )}
        </div>
      </div>

      {active && (
        <div className="mt-6 rounded-xl border border-edge bg-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-medium">
              {source.status === 'connecting' ? 'Streaming files in…' : 'Objects discovered'}
            </div>
            <div className="text-xs text-muted">
              {revealedTotal}/{grandTotal} objects
            </div>
          </div>
          <div className="mb-4 grid grid-cols-3 gap-3">
            {typesPresent.map((t) => (
              <div key={t} className="rounded-lg border border-edge bg-raised px-4 py-3">
                <div className="text-xs text-muted">
                  {TYPE_ICON[t]} {TYPE_LABEL[t] ?? t}
                </div>
                <div className="mt-0.5 text-2xl font-semibold tabular-nums">{counts?.revealed?.[t] ?? 0}</div>
              </div>
            ))}
          </div>
          <div className="max-h-72 overflow-auto rounded-lg border border-edge">
            <table className="w-full text-sm">
              <tbody>
                {(filesData?.items ?? []).map((f) => (
                  <tr key={f.id} className="animate-slide-in border-b border-edge/60 last:border-0">
                    <td className="px-3 py-1.5 text-base">{TYPE_ICON[f.media_type]}</td>
                    <td className="px-2 py-1.5 font-mono text-xs text-sub">{f.key}</td>
                    <td className="px-3 py-1.5 text-right text-xs text-muted">{human(f.size_bytes)}</td>
                    <td className="px-3 py-1.5 text-right text-xs">
                      {f.imported_task_id ? <span className="text-good">imported</span> : <span className="text-muted">new</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showImport && projects && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60" onClick={() => setShowImport(false)}>
          <div className="w-[28rem] rounded-xl border border-edge bg-surface p-5" onClick={(e) => e.stopPropagation()}>
            <div className="text-sm font-medium">Import to projects</div>
            <p className="mt-1 text-xs text-muted">Map each file type to a target project.</p>
            <div className="mt-4 space-y-3">
              {typesPresent.map((t) => (
                <label key={t} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-sub">
                    {TYPE_ICON[t]} {TYPE_LABEL[t] ?? t} ({counts?.total?.[t] ?? 0})
                  </span>
                  <select
                    className="rounded-md border border-edge bg-raised px-2 py-1.5 text-sm outline-none"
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
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowImport(false)} className="rounded-lg border border-edge px-3 py-2 text-sm text-sub">
                Cancel
              </button>
              <button
                onClick={doImport}
                disabled={importing}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/85 disabled:opacity-50"
              >
                {importing ? 'Importing…' : 'Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-lg border border-good/40 bg-surface px-4 py-3 text-sm shadow-xl">
          ✅ {toast}
        </div>
      )}
    </div>
  )
}
