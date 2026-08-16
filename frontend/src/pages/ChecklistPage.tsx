import { useEffect, useState } from 'react'
import { CHECKLIST, CHECKLIST_TOTAL } from '../checklist'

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
      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] leading-none ${
        on ? 'border-good bg-good text-white' : 'border-edge bg-raised text-transparent'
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
    <div className="mx-auto max-w-5xl">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Demo checklist</h1>
          <p className="mt-1 text-sm text-muted">Client capability list — tick what the platform covers today.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-sub">
            <span className="text-lg font-semibold text-ink">{done}</span>
            <span className="text-muted"> / {CHECKLIST_TOTAL} ticked</span>
          </span>
          <button
            onClick={() => setTicked(new Set())}
            disabled={done === 0}
            className="rounded-lg border border-edge px-3 py-1.5 text-sm text-sub hover:border-accent hover:text-accent disabled:opacity-40 disabled:hover:border-edge disabled:hover:text-sub"
            title="Untick everything"
          >
            Clear all
          </button>
        </div>
      </div>

      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-raised">
        <div className="h-full rounded-full bg-good transition-all" style={{ width: `${pct}%` }} />
      </div>

      <div className="mt-6 space-y-4">
        {CHECKLIST.map((category) => {
          const catDone = category.items.filter((i) => ticked.has(i.id)).length
          return (
            <section key={category.title} className="rounded-xl border border-edge bg-surface p-5">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-sm font-medium text-sub">{category.title}</h2>
                <span className="text-xs tabular-nums text-muted">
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
                      className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-raised/60"
                    >
                      <Tick on={on} />
                      <span className="w-6 shrink-0 text-xs tabular-nums text-muted">{item.id}</span>
                      <span className={`min-w-0 flex-1 text-sm ${on ? 'text-muted line-through' : 'text-ink'}`}>
                        {item.text}
                        {item.note && <span className="ml-1.5 text-xs text-muted no-underline">({item.note})</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
