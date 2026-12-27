import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { engineArea } from '../poster/render'
import { canvasSize } from '../poster/types'
import { useStudio } from '../state/StudioContext'
import { badgeRects, type GridParams } from './effects/grid'
import { blobPoints, type MeshParams } from './effects/mesh'

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** Draggable points over the preview: mesh colours and hand-placed badges. */
export function CanvasHandles() {
  const { doc, asset, patchParams } = useStudio()
  const box = useRef<HTMLDivElement>(null)
  const { w, h } = canvasSize(doc.canvas)
  const area = engineArea(doc, asset)

  let spots: [number, number][] = []
  let key = 'points'
  let name = 'Colour blob'
  if (doc.mode === 'mesh') spots = blobPoints(doc.params as unknown as MeshParams, doc.seed)
  else if (doc.mode === 'grid' && doc.params.tags && doc.params.tagMode === 'edge' && doc.text.style !== 'none') {
    const { rects } = badgeRects({ W: area.w, H: area.h, U: area.U, seed: doc.seed, text: doc.text, textRect: null }, doc.params as unknown as GridParams)
    spots = rects.map((r) => [(r.x + r.w / 2) / area.w, (r.y + r.h / 2) / area.h])
    key = 'tagPoints'
    name = 'Badge'
  }
  if (!spots.length) return null

  const move = (index: number, x: number, y: number) => {
    const old = doc.params[key] as number[]
    const points = Array.from({ length: Math.max(old.length, index * 2 + 2) }, (_, i) => old[i] ?? -1)
    points[index * 2] = clamp(x)
    points[index * 2 + 1] = clamp(y)
    patchParams({ [key]: points })
  }
  const drag = (index: number) => (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = box.current!.getBoundingClientRect()
    move(index, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  }
  const nudge = (index: number) => (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]
    if (!step) return
    e.preventDefault()
    move(index, spots[index][0] + step[0], spots[index][1] + step[1])
  }

  return (
    <div
      ref={box} className="pointer-events-none absolute"
      style={{ left: `${(area.x / w) * 100}%`, top: `${(area.y / h) * 100}%`, width: `${(area.w / w) * 100}%`, height: `${(area.h / h) * 100}%` }}
    >
      {spots.map(([x, y], i) => (
        <button
          key={i} type="button" aria-label={`${name} ${i + 1}. Drag, or use the arrow keys`} title="Drag to move"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag(i)} onKeyDown={nudge(i)}
          className="pointer-events-auto absolute size-6 -translate-1/2 touch-none rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.55)] !cursor-grab active:!cursor-grabbing"
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
        />
      ))}
    </div>
  )
}
