import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { api } from '../api/client'
import type { Project } from '../api/types'

const ACCEPT: Record<string, string> = {
  image: '.jpg,.jpeg,.png,.webp,.bmp',
  video: '.mp4,.mov,.webm,.mkv',
  audio: '.wav,.mp3,.m4a,.flac,.ogg',
  text: '.txt,.md',
}

export default function AddTasks({ project, onClose }: { project: Project; onClose: () => void }) {
  const qc = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [pasted, setPasted] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ created: number; errors: { file: string; error: string }[] } | null>(null)
  const [error, setError] = useState('')

  function addFiles(list: FileList | null) {
    if (!list) return
    setFiles((fs) => [...fs, ...Array.from(list)])
    setResult(null)
  }

  async function submit() {
    setBusy(true)
    setError('')
    try {
      let created = 0
      let errors: { file: string; error: string }[] = []
      if (files.length) {
        const res = await api.uploadTasks(project.id, files)
        created += res.created.length
        errors = res.errors
      }
      if (project.modality === 'text' && pasted.trim()) {
        const res = await api.pasteTextTasks(project.id, pasted)
        created += res.created.length
      }
      qc.invalidateQueries()
      setResult({ created, errors })
      setFiles([])
      setPasted('')
      if (!errors.length) setTimeout(onClose, 1200)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const canSubmit = files.length > 0 || (project.modality === 'text' && pasted.trim().length > 0)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="w-[32rem] rounded-xl border border-edge bg-surface p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Add tasks</h2>
            <p className="mt-0.5 text-xs text-muted">
              Upload {project.modality} files to <span className="text-sub">{project.name}</span> — they join the
            queue as unlabeled items.
            </p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-ink">✕</button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            addFiles(e.dataTransfer.files)
          }}
          onClick={() => inputRef.current?.click()}
          className={`mt-5 cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            dragOver ? 'border-accent bg-accent/10' : 'border-edge hover:border-accent/60'
          }`}
        >
          <div className="text-3xl">📤</div>
          <div className="mt-2 text-sm text-sub">Drag & drop {project.modality} files here, or click to browse</div>
          <div className="mt-1 text-xs text-muted">{ACCEPT[project.modality]} · max 200 MB each</div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT[project.modality]}
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
        </div>

        {files.length > 0 && (
          <div className="mt-3 max-h-36 space-y-1 overflow-auto">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="flex items-center justify-between rounded-md border border-edge px-3 py-1.5 text-xs">
                <span className="truncate text-sub">{f.name}</span>
                <span className="ml-2 flex shrink-0 items-center gap-2 text-muted">
                  {(f.size / 1024 / 1024).toFixed(1)} MB
                  <button onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))} className="hover:text-critical">✕</button>
                </span>
              </div>
            ))}
          </div>
        )}

        {project.modality === 'text' && (
          <>
            <div className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">Or paste text</div>
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={'Paste documents here — each blank-line-separated paragraph becomes its own task.'}
              className="mt-2 h-28 w-full resize-none rounded-md border border-edge bg-raised p-3 text-sm text-sub outline-none focus:border-accent"
            />
          </>
        )}

        {result && (
          <div className="mt-3 rounded-lg border border-good/40 bg-good/10 p-3 text-xs text-good">
            ✅ {result.created} task{result.created === 1 ? '' : 's'} created
            {result.errors.map((e) => (
              <div key={e.file} className="mt-1 text-warn">⚠ {e.file}: {e.error}</div>
            ))}
          </div>
        )}
        {error && <div className="mt-3 text-xs text-critical">{error}</div>}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-edge px-4 py-2 text-sm text-sub">
            Close
          </button>
          <button
            onClick={submit}
            disabled={busy || !canSubmit}
            className="rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent/85 disabled:opacity-40"
          >
            {busy ? 'Uploading…' : `Add ${files.length + (project.modality === 'text' && pasted.trim() ? 1 : 0) || ''} task${files.length === 1 && !pasted.trim() ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  )
}
