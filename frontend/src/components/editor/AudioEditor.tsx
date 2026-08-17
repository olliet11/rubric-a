import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import RegionsPlugin, { type Region } from 'wavesurfer.js/dist/plugins/regions.js'
import type { ResultItem } from '../../api/types'
import { EditorProps, newId } from './common'

export default function AudioEditor(props: EditorProps) {
  const { task, items, suggestions, selectedId, activeLabel, colorOf, setItems, setSelectedId, acceptSuggestion } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const wsRef = useRef<WaveSurfer | null>(null)
  const regionsRef = useRef<RegionsPlugin | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const syncing = useRef(false)

  // init once (StrictMode-guarded); peaks come precomputed from the server so the
  // waveform renders instantly without client-side audio decoding
  useEffect(() => {
    if (!containerRef.current || wsRef.current) return
    let cancelled = false
    const container = containerRef.current
    ;(async () => {
      let peaks: number[] | undefined
      let duration: number | undefined
      try {
        const res = await fetch(`/api/tasks/${task.id}/waveform`)
        if (res.ok) ({ peaks, duration } = await res.json())
      } catch {
        /* fall back to client decode */
      }
      if (cancelled || wsRef.current) return
      const regions = RegionsPlugin.create()
      const ws = WaveSurfer.create({
        container,
        url: task.data.audio,
        peaks: peaks ? [peaks] : undefined,
        duration,
        height: 132,
        waveColor: '#4C7F45',
        progressColor: '#6FC45C',
        cursorColor: '#ffffff',
        barWidth: 2,
        barGap: 1,
        barRadius: 2,
      })
      ws.registerPlugin(regions)
      regions.enableDragSelection({ color: 'rgba(124,92,255,0.18)' })
      if (peaks && duration) setReady(true)
      ws.on('ready', () => setReady(true))
    ws.on('play', () => setPlaying(true))
    ws.on('pause', () => setPlaying(false))

    regions.on('region-created', (region: Region) => {
      if (syncing.current) return
      // user-drawn region → new annotation item
      const item: ResultItem = {
        id: newId(),
        type: 'audiolabels',
        from_name: 'label',
        to_name: 'audio',
        value: { start: round3(region.start), end: round3(region.end), audiolabels: [activeLabelRef.current], text: '' },
      }
      region.remove()
      setItems((its) => [...its, item])
      setSelectedId(item.id)
    })
    regions.on('region-updated', (region: Region) => {
      if (syncing.current) return
      const id = (region as any).id as string
      setItems((its) =>
        its.map((i) => (i.id === id ? { ...i, value: { ...i.value, start: round3(region.start), end: round3(region.end) } } : i)),
      )
    })
    regions.on('region-clicked', (region: Region, e: MouseEvent) => {
      e.stopPropagation()
      const id = (region as any).id as string
      const ghost = suggestionsRef.current.find((s) => s.id === id)
      if (ghost) acceptRef.current(ghost)
      else setSelectedId(id)
    })

      wsRef.current = ws
      regionsRef.current = regions
    })()
    return () => {
      cancelled = true
      wsRef.current?.destroy()
      wsRef.current = null
      regionsRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id])

  // keep latest values in refs for the event handlers above
  const activeLabelRef = useRef(activeLabel)
  activeLabelRef.current = activeLabel
  const suggestionsRef = useRef(suggestions)
  suggestionsRef.current = suggestions
  const acceptRef = useRef(acceptSuggestion)
  acceptRef.current = acceptSuggestion

  // sync items+suggestions → regions
  useEffect(() => {
    const regions = regionsRef.current
    if (!regions || !ready) return
    syncing.current = true
    regions.clearRegions()
    for (const i of items.filter((x) => x.type === 'audiolabels')) {
      const color = colorOf(i.value.audiolabels?.[0])
      regions.addRegion({
        id: i.id,
        start: i.value.start ?? 0,
        end: i.value.end ?? 1,
        color: hexToRgba(color, selectedId === i.id ? 0.4 : 0.25),
        drag: true,
        resize: true,
        content: i.value.audiolabels?.[0] ?? '',
      })
    }
    for (const s of suggestions.filter((x) => x.type === 'audiolabels')) {
      const color = colorOf(s.value.audiolabels?.[0])
      regions.addRegion({
        id: s.id,
        start: s.value.start ?? 0,
        end: s.value.end ?? 1,
        color: hexToRgba(color, 0.12),
        drag: false,
        resize: false,
        content: (s.value.text ?? '').slice(0, 28),
      })
    }
    syncing.current = false
  }, [items, suggestions, ready, selectedId, colorOf])

  const selected = items.find((i) => i.id === selectedId && i.type === 'audiolabels')

  return (
    <div className="mx-auto max-w-4xl">
      <div className="rounded-xl border border-canvasedge bg-canvasraised p-5">
        <div ref={containerRef} />
        <div className="mt-3 flex items-center gap-3">
          <button
            onClick={() => wsRef.current?.playPause()}
            disabled={!ready}
            className="rounded-lg border border-canvasedge px-4 py-1.5 text-sm text-white hover:border-accent hover:text-accent disabled:opacity-40"
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <span className="text-xs text-muted">
            {ready ? `${(task.meta.duration ?? 0).toFixed(1)}s · drag on the waveform to create a ${activeLabel} region` : 'decoding waveform…'}
          </span>
        </div>
      </div>

      {selected && (
        <div className="mt-4 rounded-xl border border-canvasedge bg-canvasraised p-4">
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
            Transcript — {selected.value.start?.toFixed(2)}s → {selected.value.end?.toFixed(2)}s
          </div>
          <textarea
            value={selected.value.text ?? ''}
            onChange={(e) =>
              setItems((its) => its.map((i) => (i.id === selected.id ? { ...i, value: { ...i.value, text: e.target.value } } : i)))
            }
            placeholder="Type the transcription for this segment…"
            className="h-24 w-full resize-none rounded-lg border border-canvasedge bg-canvas p-3 text-sm text-white outline-none focus:border-accent"
          />
        </div>
      )}
    </div>
  )
}

function round3(v: number) {
  return Math.round(v * 1000) / 1000
}

function hexToRgba(hex: string, alpha: number) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}
