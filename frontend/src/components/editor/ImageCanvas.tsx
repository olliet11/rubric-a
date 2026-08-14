import Konva from 'konva'
import { useEffect, useRef, useState } from 'react'
import { Group, Image as KImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import useImage from 'use-image'
import { api } from '../../api/client'
import type { ResultItem } from '../../api/types'
import { EditorProps, newId } from './common'

export default function ImageCanvas(props: EditorProps) {
  const { task, items, suggestions, selectedId, activeLabel, tool, colorOf, setItems, setSelectedId, acceptSuggestion } = props
  const [img] = useImage(task.data.image ?? '')
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [samBusy, setSamBusy] = useState(false)
  const trRef = useRef<Konva.Transformer>(null)
  const shapeRefs = useRef<Record<string, Konva.Rect>>({})
  const drawStart = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const availW = el.clientWidth
      const availH = el.clientHeight
      const iw = img?.width ?? task.meta.original_width ?? 4
      const ih = img?.height ?? task.meta.original_height ?? 3
      const scale = Math.min(availW / iw, availH / ih)
      setSize({ w: Math.max(iw * scale, 50), h: Math.max(ih * scale, 50) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [img, task.meta])

  useEffect(() => {
    const tr = trRef.current
    if (!tr) return
    const node = selectedId ? shapeRefs.current[selectedId] : null
    tr.nodes(node ? [node] : [])
    tr.getLayer()?.batchDraw()
  }, [selectedId, items, size])

  const toPct = (v: number, dim: 'w' | 'h') => (100 * v) / (dim === 'w' ? size.w : size.h)
  const toPx = (v: number, dim: 'w' | 'h') => (v / 100) * (dim === 'w' ? size.w : size.h)

  function updateGeometry(id: string, xPx: number, yPx: number, wPx: number, hPx: number) {
    setItems((its) =>
      its.map((i) =>
        i.id === id
          ? {
              ...i,
              value: {
                ...i.value,
                x: Math.max(0, Math.min(toPct(xPx, 'w'), 100)),
                y: Math.max(0, Math.min(toPct(yPx, 'h'), 100)),
                width: Math.max(0.3, toPct(wPx, 'w')),
                height: Math.max(0.3, toPct(hPx, 'h')),
              },
            }
          : i,
      ),
    )
  }

  async function handleStagePointer(e: Konva.KonvaEventObject<MouseEvent>, phase: 'down' | 'move' | 'up') {
    const stage = e.target.getStage()
    const pos = stage?.getPointerPosition()
    if (!pos) return
    if (tool === 'draw') {
      if (phase === 'down') {
        drawStart.current = pos
        setDraft({ x: pos.x, y: pos.y, w: 0, h: 0 })
        setSelectedId(null)
      } else if (phase === 'move' && drawStart.current) {
        const s = drawStart.current
        setDraft({ x: Math.min(s.x, pos.x), y: Math.min(s.y, pos.y), w: Math.abs(pos.x - s.x), h: Math.abs(pos.y - s.y) })
      } else if (phase === 'up' && drawStart.current && draft) {
        drawStart.current = null
        if (draft.w > 6 && draft.h > 6) {
          const item: ResultItem = {
            id: newId(),
            type: 'rectanglelabels',
            from_name: 'label',
            to_name: 'image',
            original_width: task.meta.original_width,
            original_height: task.meta.original_height,
            value: {
              x: toPct(draft.x, 'w'),
              y: toPct(draft.y, 'h'),
              width: toPct(draft.w, 'w'),
              height: toPct(draft.h, 'h'),
              rotation: 0,
              rectanglelabels: [activeLabel],
            },
          }
          setItems((its) => [...its, item])
          setSelectedId(item.id)
        }
        setDraft(null)
      }
    } else if (tool === 'sam' && phase === 'down' && !samBusy) {
      setSamBusy(true)
      try {
        const item = await api.sam(task.id, [{ x: toPct(pos.x, 'w'), y: toPct(pos.y, 'h'), positive: true }])
        item.value.polygonlabels = [activeLabel]
        item.id = newId()
        setItems((its) => [...its, item])
      } catch {
        /* no mask found — ignore */
      } finally {
        setSamBusy(false)
      }
    } else if (tool === 'select' && phase === 'down' && e.target === e.target.getStage()) {
      setSelectedId(null)
    }
  }

  function renderBox(i: ResultItem, ghost: boolean) {
    const color = colorOf(i.value.rectanglelabels?.[0])
    const x = toPx(i.value.x ?? 0, 'w')
    const y = toPx(i.value.y ?? 0, 'h')
    const w = toPx(i.value.width ?? 0, 'w')
    const h = toPx(i.value.height ?? 0, 'h')
    const label = i.value.rectanglelabels?.[0] ?? ''
    const chip = ghost && i.score != null ? `${label} ${i.score.toFixed(2)}` : label
    return (
      <Group key={i.id}>
        <Rect
          ref={(n) => {
            if (n && !ghost) shapeRefs.current[i.id] = n
          }}
          x={x}
          y={y}
          width={w}
          height={h}
          stroke={color}
          strokeWidth={selectedId === i.id ? 2.5 : 1.8}
          dash={ghost ? [6, 4] : undefined}
          fill={ghost ? `${color}18` : `${color}26`}
          draggable={!ghost && tool === 'select'}
          onClick={() => (ghost ? acceptSuggestion(i) : setSelectedId(i.id))}
          onTap={() => (ghost ? acceptSuggestion(i) : setSelectedId(i.id))}
          onDragEnd={(e) => updateGeometry(i.id, e.target.x(), e.target.y(), w, h)}
          onTransformEnd={(e) => {
            const node = e.target
            const sw = Math.max(node.width() * node.scaleX(), 4)
            const sh = Math.max(node.height() * node.scaleY(), 4)
            node.scaleX(1)
            node.scaleY(1)
            updateGeometry(i.id, node.x(), node.y(), sw, sh)
          }}
        />
        <Rect x={x} y={Math.max(y - 16, 0)} width={Math.max(chip.length * 6.4 + 8, 30)} height={15} fill={color} cornerRadius={3} opacity={ghost ? 0.75 : 1} listening={false} />
        <Text x={x + 4} y={Math.max(y - 13, 3)} text={chip} fontSize={10} fill="#fff" listening={false} />
      </Group>
    )
  }

  function renderPolygon(i: ResultItem, ghost: boolean) {
    const color = colorOf(i.value.polygonlabels?.[0])
    const pts = (i.value.points ?? []).flatMap(([px, py]) => [toPx(px, 'w'), toPx(py, 'h')])
    return (
      <Line
        key={i.id}
        points={pts}
        closed
        stroke={color}
        strokeWidth={2}
        dash={ghost ? [6, 4] : undefined}
        fill={`${color}30`}
        onClick={() => (ghost ? acceptSuggestion(i) : setSelectedId(i.id))}
      />
    )
  }

  return (
    <div ref={containerRef} className="relative flex h-full items-center justify-center">
      <div className="relative" style={{ width: size.w, height: size.h }}>
        <Stage
          width={size.w}
          height={size.h}
          onMouseDown={(e) => handleStagePointer(e, 'down')}
          onMouseMove={(e) => handleStagePointer(e, 'move')}
          onMouseUp={(e) => handleStagePointer(e, 'up')}
          style={{ cursor: tool === 'draw' ? 'crosshair' : tool === 'sam' ? 'cell' : 'default' }}
        >
          <Layer>
            {img && <KImage image={img} width={size.w} height={size.h} listening={false} />}
            {items.map((i) => (i.type === 'polygonlabels' ? renderPolygon(i, false) : i.type === 'rectanglelabels' ? renderBox(i, false) : null))}
            {suggestions.map((s) => (s.type === 'polygonlabels' ? renderPolygon(s, true) : s.type === 'rectanglelabels' ? renderBox(s, true) : null))}
            {draft && <Rect x={draft.x} y={draft.y} width={draft.w} height={draft.h} stroke="#7C5CFF" strokeWidth={1.5} dash={[4, 3]} fill="#7C5CFF22" />}
            <Transformer ref={trRef} rotateEnabled={false} anchorSize={7} anchorCornerRadius={2} borderStroke="#7C5CFF" anchorStroke="#7C5CFF" anchorFill="#1a1a19" />
          </Layer>
        </Stage>
        {samBusy && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <div className="rounded-lg bg-surface px-4 py-2 text-sm text-sub shadow-xl">✦ segmenting…</div>
          </div>
        )}
      </div>
    </div>
  )
}
