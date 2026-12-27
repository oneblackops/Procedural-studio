import { useEffect, useRef } from 'react'
import { EFFECTS } from './effects'
import type { Asset } from '../lib/types'
import { renderToCanvas } from '../poster/render'
import { canvasSize, type PosterDoc } from '../poster/types'
import { useFonts } from '../state/fontStore'

/** A live poster at a given on-screen width. `delay` lets less important previews wait. */
export function PosterCanvas({ doc, asset, width, delay = 0, label }: {
  doc: PosterDoc; asset: Asset | null; width: number; delay?: number; label?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Fonts can finish loading after the first paint.
  const { version: fontVersion } = useFonts()
  const { w, h } = canvasSize(doc.canvas)

  useEffect(() => {
    if (width < 1) return
    const full = Math.min(2, (width * Math.min(2, window.devicePixelRatio || 1)) / w)
    // Per-pixel engines draw a quick half-size pass first, then sharpen once input settles.
    const quick = EFFECTS[doc.mode].slow && delay === 0
    const paint = (scale: number) => ref.current && renderToCanvas(ref.current, doc, asset, scale)
    let frame = 0
    const timer = setTimeout(() => {
      frame = requestAnimationFrame(() => paint(quick ? full / 2 : full))
    }, delay)
    const sharpen = quick ? setTimeout(() => paint(full), 220) : undefined
    return () => {
      clearTimeout(timer)
      clearTimeout(sharpen)
      cancelAnimationFrame(frame)
    }
  }, [doc, asset, width, delay, w, fontVersion])

  return (
    <canvas
      ref={ref} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={{ width, height: (width * h) / w }} className="block"
    />
  )
}
