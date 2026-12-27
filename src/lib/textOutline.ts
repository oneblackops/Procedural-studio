import ImageTracer from 'imagetracerjs'
import { fontOf, measure, type FontSpec } from '../poster/text'
import { smoothClosed } from './geometry'
import type { AssetSource, Pt, Seg, Shape } from './types'

const SIZE = 420
const cache = new Map<string, Seg[]>()
/** Scripts whose letters join or combine have to be drawn as whole words. */
const JOINED = /[\u0300-\u036f\u0590-\u08ff\u0900-\u0fff\u1000-\u109f\u1780-\u17ff]|[\ud800-\udfff]/

const signedArea = (p: Pt[]) => p.reduce((sum, [x, y], i) => {
  const [a, b] = p[(i + 1) % p.length]
  return sum + x * b - a * y
}, 0)

/** 1 unit = 1em, starting at 0 on the baseline. Holes run the opposite way, so any fill rule works. */
function traceGlyphs(value: string, font: FontSpec): Seg[] {
  const key = `${value}|${font.family}|${font.weight}|${font.italic}|${font.tracking}`
  const hit = cache.get(key)
  if (hit) return hit
  const wide = measure(value, font, SIZE)
  // Very long lines are traced smaller, to stay within what a canvas can hold.
  const size = Math.min(SIZE, (SIZE * 7000) / Math.max(1, wide))
  const pad = Math.ceil(size * 0.4)
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil((wide * size) / SIZE) + pad * 2
  canvas.height = Math.ceil(size * 1.9)
  const base = Math.round(size * 1.25)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#000'
  ctx.font = `${font.italic ? 'italic ' : ''}${font.weight} ${size}px ${font.family}`
  ctx.letterSpacing = `${font.tracking * size}px`
  ctx.fillText(value, pad, base)
  const segs = traceInk(ctx).map((s) => ({ k: s.k, p: s.p.map((n, i) => (n - (i % 2 ? base : pad)) / size) }) as Seg)
  if (cache.size > 600) cache.clear()
  cache.set(key, segs)
  return segs
}

/** Outlines whatever is drawn in black on a white canvas, in its pixels. Holes run the opposite way. */
export function traceInk(ctx: CanvasRenderingContext2D): Seg[] {
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  for (let i = 0; i < image.data.length; i += 4) image.data[i] = image.data[i + 1] = image.data[i + 2] = image.data[i] < 128 ? 0 : 255
  const [ink] = ImageTracer.imagedataToTracedata(image, {
    ltres: 0.5, qtres: 0.5, rightangleenhance: true, pathomit: 6, colorquantcycles: 1,
    pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
  }).layers
  return ink.flatMap((path) => {
    const pts: Pt[] = []
    for (const s of path.segments) {
      if (s.type === 'Q' && s.x3 !== undefined && s.y3 !== undefined) {
        pts.push([(s.x1 + 2 * s.x2 + s.x3) / 4, (s.y1 + 2 * s.y2 + s.y3) / 4], [s.x3, s.y3])
      } else pts.push([s.x2, s.y2])
    }
    if (signedArea(pts) > 0 === path.isholepath) pts.reverse()
    return smoothClosed(pts, 0.9)
  })
}

/** One line of text as vector shapes, a letter at a time so repeats cost nothing. */
export function outlineText(value: string, font: FontSpec): Seg[][] {
  if (JOINED.test(value)) return [traceGlyphs(value, font)].filter((x) => x.length)
  return [...value].flatMap((char, i) => {
    if (!char.trim()) return []
    // Measured in context, which keeps the font's kerning.
    const x = (measure(value.slice(0, i + 1), font, 100) - measure(char, font, 100)) / 100
    const segs = traceGlyphs(char, { ...font, tracking: 0 }).map((s) => ({ k: s.k, p: s.p.map((n, q) => (q % 2 ? n : n + x)) }) as Seg)
    return segs.length ? [segs] : []
  })
}

/** A typed wordmark becomes ordinary artwork, so every engine can draw, mask and hatch it. */
export function wordmarkShapes(source: Extract<AssetSource, { kind: 'text' }>): Shape[] {
  const font = fontOf(source)
  const lines = source.text.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6)
  const widths = lines.map((line) => measure(line, font, 100) / 100)
  const widest = Math.max(0, ...widths)
  const shapes: Shape[] = []
  lines.forEach((line, row) => {
    for (const segs of outlineText(line, font)) {
      const [dx, dy] = [(widest - widths[row]) / 2, row * font.leading]
      shapes.push({
        // Hundreds of units, like other artwork, so later rounding cannot be seen.
        segs: segs.map((s) => ({ k: s.k, p: s.p.map((n, i) => (n + (i % 2 ? dy : dx)) * 300) }) as Seg),
        fill: '#1a1a1a', stroke: null, colorKey: shapes.length, role: 'shape',
      })
    }
  })
  return shapes
}
