import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { Modality } from '../api/types'
import { MODALITY_ICON } from './icons'

const PALETTE = ['#7C5CFF', '#22C55E', '#F59E0B', '#EF4444', '#06B6D4', '#EC4899', '#84CC16', '#3987e5']

const MODALITIES: { key: Modality; title: string; assist: string }[] = [
  { key: 'image', title: 'Image', assist: 'boxes · YOLO + SAM assist' },
  { key: 'text', title: 'Text', assist: 'spans · spaCy NER assist' },
  { key: 'video', title: 'Video', assist: 'tracked boxes · ByteTrack' },
  { key: 'audio', title: 'Audio', assist: 'segments · Whisper ASR' },
]

/** Mirrors STARTER_LABELS in app/ontology.py — names the bundled models can actually
 *  suggest, so Auto-annotate works on the new project before anyone edits the ontology. */
const STARTER: Record<Modality, string[]> = {
  image: ['person', 'car', 'dog'],
  text: ['PERSON', 'ORG', 'DATE'],
  video: ['person', 'car', 'truck'],
  audio: ['speech', 'noise'],
}

interface Row {
  key: string
  name: string
  color: string
  hotkey: string
}

function starterRows(modality: Modality): Row[] {
  return STARTER[modality].map((name, i) => ({
    key: `starter-${modality}-${i}`,
    name,
    color: PALETTE[i % PALETTE.length],
    hotkey: String(i + 1),
  }))
}

export default function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [guidelines, setGuidelines] = useState('')
  const [modality, setModality] = useState<Modality>('image')
  const [rows, setRows] = useState<Row[]>(() => starterRows('image'))
  const [labelsEdited, setLabelsEdited] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const names = rows.map((r) => r.name.trim())
  const labelsInvalid = rows.length === 0 || names.some((n) => !n) || new Set(names).size !== names.length
  const canCreate = !!name.trim() && !labelsInvalid && !saving

  function pickModality(m: Modality) {
    setModality(m)
    // an untouched ontology follows the modality; a hand-edited one is never overwritten
    if (!labelsEdited) setRows(starterRows(m))
  }

  function update(key: string, patch: Partial<Row>) {
    setLabelsEdited(true)
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  function addRow() {
    setLabelsEdited(true)
    setRows((rs) => {
      const nextHotkey = String(rs.length + 1)
      return [
        ...rs,
        {
          key: `new-${Date.now()}-${rs.length}`,
          name: '',
          color: PALETTE[rs.length % PALETTE.length],
          hotkey: nextHotkey.length === 1 ? nextHotkey : '',
        },
      ]
    })
  }

  async function create() {
    setSaving(true)
    setError('')
    try {
      const project = await api.createProject({
        name: name.trim(),
        modality,
        description: description.trim(),
        guidelines: guidelines.trim(),
        labels: rows.map((r) => ({ name: r.name.trim(), color: r.color, hotkey: r.hotkey.trim() || null })),
      })
      qc.invalidateQueries()
      onClose()
      navigate(`/projects/${project.id}`)
    } catch (e: any) {
      setError(e.message)
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30" onClick={onClose}>
      <div
        className="max-h-[88vh] w-[36rem] overflow-auto rounded-xl border border-edge bg-surface p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold">New project</h2>
            <p className="mt-0.5 text-xs text-muted">
              A project holds one modality and one ontology. Add data right after — upload files or import from a
              connected source.
            </p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-ink">✕</button>
        </div>

        <label className="mt-5 block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Name</span>
          <input
            value={name}
            autoFocus
            placeholder="e.g. Storefront CCTV audit"
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-raised px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </label>

        <label className="mt-4 block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Description</span>
          <input
            value={description}
            placeholder="One line on what this project is for (optional)"
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-raised px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </label>

        <div className="mt-5 text-xs font-medium uppercase tracking-wide text-muted">Modality</div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {MODALITIES.map((m) => {
            const Icon = MODALITY_ICON[m.key]
            const on = modality === m.key
            return (
              <button
                key={m.key}
                onClick={() => pickModality(m.key)}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  on ? 'border-accent bg-accentsoft' : 'border-edge hover:border-accent/60'
                }`}
              >
                <Icon className={`h-4 w-4 ${on ? 'text-accentink' : 'text-muted'}`} />
                <div className="mt-1.5 text-sm font-medium">{m.title}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-muted">{m.assist}</div>
              </button>
            )
          })}
        </div>

        <div className="mt-5 flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Starter ontology</span>
          <span className="text-[11px] text-muted">editable later under Ontology</span>
        </div>
        <div className="mt-2 space-y-2">
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[2rem_1fr_5rem_2rem] items-center gap-2">
              <input
                type="color"
                value={r.color}
                onChange={(e) => update(r.key, { color: e.target.value })}
                className="h-8 w-8 cursor-pointer rounded-md border border-edge bg-raised p-0.5"
                title="label color"
              />
              <input
                value={r.name}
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
                title="hotkey"
              />
              <button
                onClick={() => {
                  setLabelsEdited(true)
                  setRows((rs) => rs.filter((x) => x.key !== r.key))
                }}
                className="text-muted hover:text-critical"
                title="remove label"
              >
                🗑
              </button>
            </div>
          ))}
        </div>
        <button
          onClick={addRow}
          className="mt-2 w-full rounded-lg border border-dashed border-edge py-2 text-sm text-sub hover:border-accent hover:text-accent"
        >
          + Add label
        </button>

        <label className="mt-5 block">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">Annotator guidelines</span>
          <textarea
            value={guidelines}
            placeholder="Shown in the labeling sidebar — e.g. box every visible person, skip reflections (optional)"
            onChange={(e) => setGuidelines(e.target.value)}
            className="mt-1.5 h-20 w-full resize-none rounded-md border border-edge bg-raised p-3 text-sm outline-none focus:border-accent"
          />
        </label>

        {labelsInvalid && (
          <div className="mt-3 text-xs text-critical">
            {rows.length === 0 ? 'Add at least one label.' : 'Label names must be non-empty and unique.'}
          </div>
        )}
        {error && <div className="mt-3 text-xs text-critical">{error}</div>}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-edge px-4 py-2 text-sm text-sub">
            Cancel
          </button>
          <button
            onClick={create}
            disabled={!canCreate}
            className="rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accentink disabled:opacity-40"
          >
            {saving ? 'Creating…' : 'Create project'}
          </button>
        </div>
      </div>
    </div>
  )
}
