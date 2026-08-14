import { useMemo } from 'react'
import type { ResultItem } from '../../api/types'
import { EditorProps, newId } from './common'

interface Segment {
  start: number
  end: number
  item: ResultItem | null
  ghost: boolean
}

export default function TextEditor(props: EditorProps) {
  const { task, items, suggestions, selectedId, activeLabel, colorOf, setItems, setSelectedId, acceptSuggestion } = props
  const text = task.data.text ?? ''

  const segments = useMemo<Segment[]>(() => {
    const spans = [
      ...items.filter((i) => i.type === 'labels').map((i) => ({ i, ghost: false })),
      ...suggestions.filter((i) => i.type === 'labels').map((i) => ({ i, ghost: true })),
    ]
    const bounds = new Set<number>([0, text.length])
    spans.forEach(({ i }) => {
      bounds.add(Math.max(0, i.value.start ?? 0))
      bounds.add(Math.min(text.length, i.value.end ?? 0))
    })
    const sorted = [...bounds].sort((a, b) => a - b)
    const segs: Segment[] = []
    for (let k = 0; k < sorted.length - 1; k++) {
      const [s, e] = [sorted[k], sorted[k + 1]]
      // solid spans win over ghosts
      const cover =
        spans.find(({ i, ghost }) => !ghost && (i.value.start ?? 0) <= s && (i.value.end ?? 0) >= e) ??
        spans.find(({ i }) => (i.value.start ?? 0) <= s && (i.value.end ?? 0) >= e)
      segs.push({ start: s, end: e, item: cover?.i ?? null, ghost: cover?.ghost ?? false })
    }
    return segs
  }, [text, items, suggestions])

  function handleMouseUp() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !activeLabel) return
    const range = sel.getRangeAt(0)
    const startEl = (range.startContainer.parentElement as HTMLElement)?.closest('[data-start]')
    const endEl = (range.endContainer.parentElement as HTMLElement)?.closest('[data-start]')
    if (!startEl || !endEl) return
    const start = Number(startEl.getAttribute('data-start')) + range.startOffset
    const end = Number(endEl.getAttribute('data-start')) + range.endOffset
    sel.removeAllRanges()
    if (end <= start) return
    // reject overlaps with existing solid spans
    const overlaps = items.some((i) => i.type === 'labels' && (i.value.start ?? 0) < end && start < (i.value.end ?? 0))
    if (overlaps) return
    const item: ResultItem = {
      id: newId(),
      type: 'labels',
      from_name: 'label',
      to_name: 'text',
      value: { start, end, text: text.slice(start, end), labels: [activeLabel] },
    }
    setItems((its) => [...its, item])
    setSelectedId(item.id)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div
        className="select-text rounded-xl border border-edge bg-surface p-8 text-[15px] leading-loose text-sub"
        onMouseUp={handleMouseUp}
      >
        {segments.map((seg, k) => {
          if (!seg.item)
            return (
              <span key={k} data-start={seg.start}>
                {text.slice(seg.start, seg.end)}
              </span>
            )
          const label = seg.item.value.labels?.[0]
          const color = colorOf(label)
          const isSel = selectedId === seg.item.id
          const showChip = seg.end === Math.min(seg.item.value.end ?? 0, text.length)
          return (
            <span key={k} data-start={seg.start}>
              <mark
                onClick={() => (seg.ghost ? acceptSuggestion(seg.item!) : setSelectedId(seg.item!.id))}
                className="cursor-pointer rounded-sm px-0.5 text-ink"
                style={{
                  background: seg.ghost ? `${color}26` : `${color}55`,
                  outline: isSel ? `1.5px solid ${color}` : seg.ghost ? `1px dashed ${color}` : 'none',
                }}
                title={seg.ghost ? `suggestion: ${label} — click to accept` : label}
              >
                {text.slice(seg.start, seg.end)}
                {showChip && (
                  <sup
                    className="ml-0.5 select-none rounded-sm px-1 text-[9px] font-semibold text-white"
                    style={{ background: color, opacity: seg.ghost ? 0.7 : 1 }}
                  >
                    {label}
                    {seg.ghost && seg.item.score != null ? ` ${seg.item.score.toFixed(2)}` : ''}
                  </sup>
                )}
              </mark>
            </span>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-muted">
        Select text to tag it as <span style={{ color: colorOf(activeLabel) }}>{activeLabel}</span> · dashed highlights are
        AI suggestions — click to accept.
      </p>
    </div>
  )
}
