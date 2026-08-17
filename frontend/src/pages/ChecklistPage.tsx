import { useEffect, useState } from 'react'
import { CHECKLIST, CHECKLIST_TOTAL } from '../checklist'
import { Button, Card, PageHeader } from '../components/ui'

const STORAGE_KEY = 'rubric-a:demo-checklist'

/** Ticks are a presenter's scratch pad, not project data — localStorage, no API. */
function loadTicked(): Set<number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return new Set<number>(raw ? JSON.parse(raw) : [])
  } catch {
    return new Set() // corrupt or unavailable storage shouldn't blank the page
  }
}

function Tick({ on }: { on: boolean }) {
  return (
    <span
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] leading-none transition-colors ${
        on ? 'border-accent bg-accent text-white' : 'border-edge bg-surface text-transparent'
      }`}
    >
      ✓
    </span>
  )
}

export default function ChecklistPage() {
  const [ticked, setTicked] = useState<Set<number>>(loadTicked)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ticked]))
  }, [ticked])

  function toggle(id: number) {
    setTicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const done = ticked.size
  const pct = Math.round((100 * done) / CHECKLIST_TOTAL)

  return (
    <div className="mx-auto max-w-[900px]">
      <PageHeader
        title="Demo checklist"
        subtitle="Client capability list — tick what the platform covers today."
        actions={
          <>
            <span className="text-sm text-sub">
              <span className="tnum text-lg font-semibold text-ink">{done}</span>
              <span className="tnum text-muted"> / {CHECKLIST_TOTAL} ticked</span>
            </span>
            <Button onClick={() => setTicked(new Set())} disabled={done === 0} title="Untick everything">
              Clear all
            </Button>
          </>
        }
      />

      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-edge/70">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
      </div>

      <div className="mt-6 space-y-3">
        {CHECKLIST.map((category) => {
          const catDone = category.items.filter((i) => ticked.has(i.id)).length
          return (
            <Card key={category.title} className="p-5">
              <div className="mb-3 flex items-baseline justify-between border-b border-edge pb-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">{category.title}</h2>
                <span className="tnum text-xs text-muted">
                  {catDone}/{category.items.length}
                </span>
              </div>
              <div className="space-y-0.5">
                {category.items.map((item) => {
                  const on = ticked.has(item.id)
                  return (
                    <button
                      key={item.id}
                      onClick={() => toggle(item.id)}
                      role="checkbox"
                      aria-checked={on}
                      className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised"
                    >
                      <Tick on={on} />
                      <span className="tnum w-6 shrink-0 text-xs text-muted">{item.id}</span>
                      <span className={`min-w-0 flex-1 text-sm ${on ? 'text-muted line-through' : 'text-ink'}`}>
                        {item.text}
                        {item.note && <span className="ml-1.5 text-xs text-muted no-underline">({item.note})</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
