import { useState } from 'react'
import { api } from '../api/client'
import type { Project } from '../api/types'

const FORMATS: Record<string, { key: string; name: string; desc: string }[]> = {
  image: [
    { key: 'coco', name: 'COCO JSON', desc: 'images + bbox/segmentation annotations, pixel coords' },
    { key: 'yolo', name: 'YOLO (zip)', desc: 'labels/*.txt normalized cx cy w h + dataset.yaml' },
    { key: 'json', name: 'Native JSON', desc: 'full task envelope with the unified result schema' },
  ],
  text: [
    { key: 'jsonl', name: 'JSONL', desc: 'one document per line with [start, end, label] spans' },
    { key: 'json', name: 'Native JSON', desc: 'full task envelope with the unified result schema' },
  ],
  video: [
    { key: 'jsonl', name: 'JSONL', desc: 'tracks with keyframe sequences per clip' },
    { key: 'json', name: 'Native JSON', desc: 'full task envelope with the unified result schema' },
  ],
  audio: [
    { key: 'jsonl', name: 'JSONL', desc: 'segments with start/end seconds + transcript' },
    { key: 'json', name: 'Native JSON', desc: 'full task envelope with the unified result schema' },
  ],
}

export default function ExportPanel({ project }: { project: Project }) {
  const [include, setInclude] = useState<'approved' | 'all'>('approved')
  const ready = project.stats.approved
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-4 rounded-xl border border-good/40 bg-good/10 p-5">
        <span className="text-3xl">📦</span>
        <div>
          <div className="font-semibold text-good">Dataset ready for training</div>
          <div className="mt-0.5 text-sm text-sub">
            {ready} ground-truth items verified · {project.stats.labels_total} labels total
            {project.stats.quality_pct != null && ` · quality ${project.stats.quality_pct}%`}
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3 text-sm">
        <span className="text-muted">Include:</span>
        {(['approved', 'all'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setInclude(k)}
            className={`rounded-full px-3 py-1 ${include === k ? 'bg-accent text-white' : 'bg-raised text-sub hover:text-ink'}`}
          >
            {k === 'approved' ? 'ground truth + approved' : 'everything submitted'}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {(FORMATS[project.modality] ?? FORMATS.image).map((f) => (
          <a
            key={f.key}
            href={api.exportUrl(project.id, f.key, include)}
            download
            className="group rounded-xl border border-edge bg-surface p-5 transition-colors hover:border-accent/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium group-hover:text-accent">{f.name}</span>
              <span className="text-muted group-hover:text-accent">⬇</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">{f.desc}</p>
          </a>
        ))}
      </div>
    </div>
  )
}
