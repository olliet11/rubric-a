import { useState } from 'react'
import { api } from '../api/client'
import type { Project } from '../api/types'
import { Card } from './ui'
import { CheckIcon, ExportIcon } from './icons'

const FORMATS: Record<string, { key: string; name: string; desc: string }[]> = {
  image: [
    { key: 'coco', name: 'COCO JSON', desc: 'images + bbox/segmentation annotations, pixel coords' },
    { key: 'yolo', name: 'YOLO (zip)', desc: 'labels/*.txt normalised cx cy w h + dataset.yaml' },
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
    <div>
      <div className="flex items-center gap-4 rounded-xl border border-accent/30 bg-accentsoft px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-surface text-accentink">
          <CheckIcon className="h-5 w-5" />
        </span>
        <div>
          <div className="text-sm font-semibold text-accentink">Dataset ready for training</div>
          <div className="tnum mt-0.5 text-xs text-sub">
            {ready} ground-truth items verified · {project.stats.labels_total.toLocaleString()} labels total
            {project.stats.quality_pct != null && ` · quality ${project.stats.quality_pct}%`}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-muted">Include</span>
        {(['approved', 'all'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setInclude(k)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              include === k
                ? 'border-ink bg-ink text-white'
                : 'border-edge bg-surface text-sub hover:border-accent hover:text-accentink'
            }`}
          >
            {k === 'approved' ? 'ground truth + approved' : 'everything submitted'}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {(FORMATS[project.modality] ?? FORMATS.image).map((f) => (
          <a key={f.key} href={api.exportUrl(project.id, f.key, include)} download className="group">
            <Card className="p-4 transition-colors group-hover:border-accent/50">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium group-hover:text-accentink">{f.name}</span>
                <ExportIcon className="h-4 w-4 text-muted group-hover:text-accentink" />
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{f.desc}</p>
            </Card>
          </a>
        ))}
      </div>
    </div>
  )
}
