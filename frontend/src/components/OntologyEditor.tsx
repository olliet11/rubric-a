import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { api } from '../api/client'
import type { Project } from '../api/types'

const PALETTE = ['#7C5CFF', '#22C55E', '#F59E0B', '#EF4444', '#06B6D4', '#EC4899', '#84CC16', '#3987e5']

interface Row {
  key: string // stable row key
  original: string | null // original label name (null = newly added)
  name: string
  color: string
  hotkey: string
}

export default function OntologyEditor({ project, onClose }: { project: Project; onClose: () => void }) {
  const qc = useQueryClient()
  const { data: usage } = useQuery({
    queryKey: ['ontologyUsage', project.id],
    queryFn: () => api.ontologyUsage(project.id),
  })
  const [rows, setRows] = useState<Row[]>(() =>
    project.label_config.labels.map((lb, i) => ({
      key: `orig-${i}`,
      original: lb.name,
      name: lb.name,
      color: lb.color,
      hotkey: lb.hotkey ?? '',
    })),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const deletions = useMemo(() => {
    const kept = new Set(rows.map((r) => r.original).filter(Boolean))
    return project.label_config.labels.map((lb) => lb.name).filter((n) => !kept.has(n))
  }, [rows, project])

  const strippedCount = deletions.reduce((sum, n) => sum + (usage?.[n] ?? 0), 0)

  const names = rows.map((r) => r.name.trim())
  const invalid = names.some((n) => !n) || new Set(names).size !== names.length

  function update(key: string, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  function addRow() {
    const nextHotkey = String(rows.length + 1)
    setRows((rs) => [
      ...rs,
      {
        key: `new-${Date.now()}-${rs.length}`,
        original: null,
        name: '',
        color: PALETTE[rs.length % PALETTE.length],
        hotkey: nextHotkey.length === 1 ? nextHotkey : '',
      },
    ])
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      const renames: Record<string, string> = {}
      for (const r of rows) {
        if (r.original && r.original !== r.name.trim()) renames[r.original] = r.name.trim()
      }
      await api.updateOntology(project.id, {
        labels: rows.map((r) => ({ name: r.name.trim(), color: r.color, hotkey: r.hotkey.trim() || null })),
        renames,
      })
      qc.invalidateQueries()
      onClose()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="max-h-[85vh] w-[34rem] overflow-auto rounded-xl border border-edge bg-surface p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Edit ontology</h2>
            <p className="mt-0.5 text-xs text-muted">
              Classes annotators use in <span className="text-sub">{project.name}</span>. Renames cascade into
              existing labels.
            </p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-ink">✕</button>
        </div>

        <div className="mt-5 space-y-2">
          <div className="grid grid-cols-[2rem_1fr_5rem_4.5rem_2rem] items-center gap-2 px-1 text-[11px] uppercase tracking-wide text-muted">
            <span /> <span>Label</span> <span>Hotkey</span> <span className="text-right">In use</span> <span />
          </div>
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[2rem_1fr_5rem_4.5rem_2rem] items-center gap-2">
              <input
                type="color"
                value={r.color}
                onChange={(e) => update(r.key, { color: e.target.value })}
                className="h-8 w-8 cursor-pointer rounded-md border border-edge bg-raised p-0.5"
                title="label color"
              />
              <input
                value={r.name}
                autoFocus={r.original === null && !r.name}
                placeholder="label name"
                onChange={(e) => update(r.key, { name: e.target.value })}
                className="rounded-md border border-edge bg-raised px-3 py-1.5 text-sm outline-none focus:border-accent"
              />
              <input
                value={r.hotkey}
                maxLength={1}
                placeholder="—"
                onChange={(e) => update(r.key, { hotkey: e.target.value })}
                className="rounded-md border border-edge bg-raised px-2 py-1.5 text-center text-sm outline-none focus:border-accent"
              />
              <span className="text-right text-xs tabular-nums text-muted">
                {r.original ? (usage?.[r.original] ?? '…') : 'new'}
              </span>
              <button
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                className="text-muted hover:text-critical"
                title="delete label"
              >
                🗑
              </button>
            </div>
          ))}
        </div>

        <button
          onClick={addRow}
          className="mt-3 w-full rounded-lg border border-dashed border-edge py-2 text-sm text-sub hover:border-accent hover:text-accent"
        >
          + Add label
        </button>

        {deletions.length > 0 && (
          <div className="mt-4 rounded-lg border border-warn/50 bg-warn/10 p-3 text-xs leading-relaxed text-warn">
            Deleting <b>{deletions.join(', ')}</b>
            {strippedCount > 0 && (
              <> removes <b>{strippedCount}</b> existing label{strippedCount === 1 ? '' : 's'} from annotations and predictions</>
            )}
            . This cannot be undone.
          </div>
        )}
        {invalid && <div className="mt-3 text-xs text-critical">Label names must be non-empty and unique.</div>}
        {error && <div className="mt-3 text-xs text-critical">{error}</div>}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-edge px-4 py-2 text-sm text-sub">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving || invalid || rows.length === 0}
            className="rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent/85 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save ontology'}
          </button>
        </div>
      </div>
    </div>
  )
}
