import Konva from 'konva'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Group, Layer, Rect, Stage, Text } from 'react-konva'
import type { ResultItem, VideoKeyframe } from '../../api/types'
import { EditorProps, newId } from './common'
import { boxAtFrame, isKeyframe, upsertKeyframe } from './interpolate'

export default function VideoEditor(props: EditorProps) {
  const { task, items, suggestions, selectedId, activeLabel, tool, colorOf, setItems, setSelectedId, acceptSuggestion } = props
  const fps = task.meta.fps ?? 24
  const frameCount = task.meta.frame_count ?? 1
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 450 })
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const drawStart = useRef<{ x: number; y: number } | null>(null)

  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The box is sized by CSS (width 100% + aspect-ratio); we only mirror its
    // actual pixel size into state for the konva Stage + timeline.
    const el = boxRef.current
    if (!el) return
    const measure = () => {
      if (el.clientWidth > 10) setSize({ w: el.clientWidth, h: el.clientHeight })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [task.meta])
  const aspect = (task.meta.width ?? 16) / (task.meta.height ?? 9)

  const seekTo = useCallback(
    (f: number) => {
      const v = videoRef.current
      if (!v) return
      const clamped = Math.max(0, Math.min(f, frameCount - 1))
      setPlaying(false)
      v.pause()
      v.currentTime = (clamped + 0.5) / fps
      setFrame(clamped)
    },
    [fps, frameCount],
  )

  // playback: follow the video clock
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    let raf = 0
    const tick = () => {
      setFrame(Math.min(Math.round(v.currentTime * fps), frameCount - 1))
      if (!v.paused && !v.ended) raf = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    if (playing) {
      v.play()
      raf = requestAnimationFrame(tick)
    } else {
      v.pause()
    }
    return () => cancelAnimationFrame(raf)
  }, [playing, fps, frameCount])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ',') seekTo(frame - 1)
      if (e.key === '.') seekTo(frame + 1)
      if (e.key === ' ') {
        e.preventDefault()
        setPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [frame, seekTo])

  const toPct = (v: number, dim: 'w' | 'h') => (100 * v) / (dim === 'w' ? size.w : size.h)
  const toPx = (v: number, dim: 'w' | 'h') => (v / 100) * (dim === 'w' ? size.w : size.h)

  function commitKeyframe(item: ResultItem, kf: VideoKeyframe) {
    setItems((its) =>
      its.map((i) =>
        i.id === item.id ? { ...i, value: { ...i.value, sequences: upsertKeyframe(i.value.sequences ?? [], kf) } } : i,
      ),
    )
  }

  function handlePointer(e: Konva.KonvaEventObject<MouseEvent>, phase: 'down' | 'move' | 'up') {
    if (tool !== 'draw' || playing) {
      if (phase === 'down' && e.target === e.target.getStage()) setSelectedId(null)
      return
    }
    const pos = e.target.getStage()?.getPointerPosition()
    if (!pos) return
    if (phase === 'down') {
      drawStart.current = pos
      setDraft({ x: pos.x, y: pos.y, w: 0, h: 0 })
    } else if (phase === 'move' && drawStart.current) {
      const s = drawStart.current
      setDraft({ x: Math.min(s.x, pos.x), y: Math.min(s.y, pos.y), w: Math.abs(pos.x - s.x), h: Math.abs(pos.y - s.y) })
    } else if (phase === 'up' && drawStart.current && draft) {
      drawStart.current = null
      if (draft.w > 6 && draft.h > 6) {
        const item: ResultItem = {
          id: newId(),
          type: 'videorectangle',
          from_name: 'label',
          to_name: 'video',
          value: {
            labels: [activeLabel],
            framesCount: frameCount,
            sequences: [
              { frame, x: toPct(draft.x, 'w'), y: toPct(draft.y, 'h'), width: toPct(draft.w, 'w'), height: toPct(draft.h, 'h'), enabled: true },
            ],
          },
        }
        setItems((its) => [...its, item])
        setSelectedId(item.id)
      }
      setDraft(null)
    }
  }

  function renderTrack(i: ResultItem, ghost: boolean) {
    const box = boxAtFrame(i.value.sequences ?? [], frame)
    if (!box) return null
    const color = colorOf(i.value.labels?.[0])
    const onKf = isKeyframe(i.value.sequences ?? [], frame)
    const x = toPx(box.x, 'w')
    const y = toPx(box.y, 'h')
    const w = toPx(box.width, 'w')
    const h = toPx(box.height, 'h')
    const label = `${i.value.labels?.[0] ?? ''}${ghost && i.score != null ? ` ${i.score.toFixed(2)}` : ''}`
    return (
      <Group key={i.id}>
        <Rect
          x={x}
          y={y}
          width={w}
          height={h}
          stroke={color}
          strokeWidth={selectedId === i.id ? 2.5 : 1.8}
          dash={ghost ? [6, 4] : onKf ? undefined : [3, 3]}
          fill={`${color}${ghost ? '14' : '22'}`}
          draggable={!ghost && tool === 'select' && !playing}
          onClick={() => (ghost ? acceptSuggestion(i) : setSelectedId(i.id))}
          onDragEnd={(e) =>
            commitKeyframe(i, { frame, x: toPct(e.target.x(), 'w'), y: toPct(e.target.y(), 'h'), width: box.width, height: box.height, enabled: true })
          }
        />
        <Rect x={x} y={Math.max(y - 16, 0)} width={Math.max(label.length * 6.4 + 8, 30)} height={15} fill={color} cornerRadius={3} opacity={ghost ? 0.7 : 1} listening={false} />
        <Text x={x + 4} y={Math.max(y - 13, 3)} text={label} fontSize={10} fill="#fff" listening={false} />
      </Group>
    )
  }

  // timeline geometry
  const TL_W = size.w
  const frameX = (f: number) => (f / Math.max(frameCount - 1, 1)) * (TL_W - 16) + 8
  const tracks = [...items, ...suggestions.map((s) => ({ ...s, __ghost: true }) as ResultItem & { __ghost?: boolean })].filter(
    (i) => i.type === 'videorectangle',
  )

  return (
    <div ref={containerRef} className="mx-auto flex h-full max-w-4xl flex-col">
      <div ref={boxRef} className="relative w-full" style={{ aspectRatio: String(aspect), maxHeight: '60vh' }}>
        <video
          ref={videoRef}
          src={task.data.video}
          muted
          playsInline
          preload="auto"
          className="absolute inset-0 h-full w-full"
          onLoadedMetadata={() => seekTo(0)}
        />
        <div className="absolute inset-0">
          <Stage
            width={size.w}
            height={size.h}
            onMouseDown={(e) => handlePointer(e, 'down')}
            onMouseMove={(e) => handlePointer(e, 'move')}
            onMouseUp={(e) => handlePointer(e, 'up')}
            style={{ cursor: tool === 'draw' ? 'crosshair' : 'default' }}
          >
            <Layer>
              {items.filter((i) => i.type === 'videorectangle').map((i) => renderTrack(i, false))}
              {suggestions.filter((i) => i.type === 'videorectangle').map((i) => renderTrack(i, true))}
              {draft && <Rect x={draft.x} y={draft.y} width={draft.w} height={draft.h} stroke="#7C5CFF" strokeWidth={1.5} dash={[4, 3]} fill="#7C5CFF22" />}
            </Layer>
          </Stage>
        </div>
      </div>

      {/* transport + FPS-based frame timeline */}
      <div className="mt-3 w-full" style={{ maxWidth: size.w }}>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="rounded-lg border border-canvasedge px-3 py-1 text-xs text-white hover:border-accent hover:text-accent"
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <button onClick={() => seekTo(frame - 1)} className="rounded-lg border border-canvasedge px-2 py-1 text-sm text-white hover:border-accent" title=", key">
            ‹
          </button>
          <button onClick={() => seekTo(frame + 1)} className="rounded-lg border border-canvasedge px-2 py-1 text-sm text-white hover:border-accent" title=". key">
            ›
          </button>
          <span className="tnum ml-2 text-xs text-muted">
            frame <span className="font-semibold text-white">{frame}</span> / {frameCount - 1} · {fps} fps ·{' '}
            {(frame / fps).toFixed(2)}s
          </span>
          <span className="ml-auto text-[11px] text-muted">◆ keyframe · dashed = interpolated</span>
        </div>
        <div className="mt-2 max-h-44 overflow-y-auto">
        <svg
          width={TL_W}
          height={26 + tracks.length * 14}
          className="cursor-pointer select-none"
          onMouseDown={(e) => {
            const rect = (e.currentTarget as SVGElement).getBoundingClientRect()
            const f = Math.round(((e.clientX - rect.left - 8) / (TL_W - 16)) * (frameCount - 1))
            seekTo(f)
          }}
        >
          {/* ruler: major tick every second (= fps frames) */}
          {Array.from({ length: Math.floor((frameCount - 1) / fps) + 1 }, (_, s) => (
            <g key={s}>
              <line x1={frameX(s * fps)} x2={frameX(s * fps)} y1={2} y2={12} stroke="#6B7684" strokeWidth={1} />
              <text x={frameX(s * fps) + 3} y={11} fontSize={8.5} fill="#6B7684">
                {s * fps}
              </text>
            </g>
          ))}
          <line x1={8} x2={TL_W - 8} y1={13} y2={13} stroke="#2C3542" strokeWidth={1} />
          {/* per-track keyframe rows */}
          {tracks.map((t, row) => {
            const color = colorOf(t.value.labels?.[0])
            const seqs = [...(t.value.sequences ?? [])].sort((a, b) => a.frame - b.frame)
            const first = seqs[0]?.frame ?? 0
            const lastEnabled = seqs.filter((k) => k.enabled)
            const last = seqs[seqs.length - 1]?.enabled ? frameCount - 1 : seqs[seqs.length - 1]?.frame ?? 0
            const y = 20 + row * 14
            const ghost = (t as any).__ghost
            return (
              <g key={t.id} opacity={ghost ? 0.45 : 1}>
                <line x1={frameX(first)} x2={frameX(last)} y1={y} y2={y} stroke={color} strokeWidth={2} strokeDasharray={ghost ? '4 3' : undefined} />
                {seqs.map((k) => (
                  <path
                    key={k.frame}
                    d={`M ${frameX(k.frame)} ${y - 4} l 4 4 l -4 4 l -4 -4 Z`}
                    fill={k.enabled ? color : '#161C25'}
                    stroke={color}
                    strokeWidth={1}
                  />
                ))}
              </g>
            )
          })}
          {/* playhead */}
          <line x1={frameX(frame)} x2={frameX(frame)} y1={0} y2={26 + tracks.length * 14} stroke="#ffffff" strokeWidth={1.5} />
        </svg>
        </div>
      </div>
    </div>
  )
}
