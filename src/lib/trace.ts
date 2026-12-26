import ImageTracer, { type TraceColor, type TracePath } from 'imagetracerjs'
import { rgbToHex } from './color'
import { smoothClosed } from './geometry'
import type { ImportOptions, Pt, Seg, Shape } from './types'

const MAX_SIDE = 900
const MIN_SIDE = 500

export async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch {
    throw new Error('This image could not be read. Try saving it again as PNG or JPG.')
  }
  return img
}

/** Decodes an upload (respecting photo rotation) and brings it to a size that traces quickly. */
export async function readRaster(file: File): Promise<{ dataUrl: string; traceMode: ImportOptions['traceMode'] }> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('This image could not be read. Try saving it again as PNG or JPG.')
  }
  const longest = Math.max(bitmap.width, bitmap.height)
  const k = longest > MAX_SIDE ? MAX_SIDE / longest : longest < MIN_SIDE ? MIN_SIDE / longest : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * k))
  canvas.height = Math.max(1, Math.round(bitmap.height * k))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  // Tinted paper is only faintly coloured, so count clearly saturated pixels.
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let vivid = 0
  for (let i = 0; i < px.length; i += 4) {
    const chroma = Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2])
    if (px[i + 3] > 127 && chroma > 80) vivid++
  }
  return { dataUrl: canvas.toDataURL('image/png'), traceMode: vivid / (px.length / 4) > 0.05 ? 'color' : 'ink' }
}

/** Otsu's method: the brightness that best separates ink from paper. */
function otsu(luma: Uint8ClampedArray): number {
  const hist = new Array<number>(256).fill(0)
  for (const v of luma) hist[v]++
  let sum = 0
  hist.forEach((n, i) => (sum += n * i))
  let sumDark = 0
  let dark = 0
  let best = 0
  let from = 127
  let to = 127
  for (let t = 0; t < 256; t++) {
    dark += hist[t]
    const light = luma.length - dark
    if (!dark) continue
    if (!light) break
    sumDark += t * hist[t]
    const between = dark * light * (sumDark / dark - (sum - sumDark) / light) ** 2
    if (between > best * 1.000001) {
      best = between
      from = to = t
    } else if (between >= best * 0.999999) {
      to = t
    }
  }
  return (from + to) / 2
}

/**
 * Starting colours for clustering. imagetracer only samples a few grid points, so
 * it can miss a whole colour; this weighs how common a colour is against how
 * different it is from those already chosen.
 */
function pickColors(px: Uint8ClampedArray, count: number): TraceColor[] {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue
    const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)
    let bin = bins.get(key)
    if (!bin) bins.set(key, (bin = { n: 0, r: 0, g: 0, b: 0 }))
    bin.n++
    bin.r += px[i]
    bin.g += px[i + 1]
    bin.b += px[i + 2]
  }
  const pool = [...bins.values()].map(({ n, r, g, b }) => ({ n, r: r / n, g: g / n, b: b / n, gap: Infinity }))
  const chosen: TraceColor[] = []
  while (chosen.length < count) {
    let best: (typeof pool)[number] | null = null
    let bestScore = 0
    for (const c of pool) {
      const score = c.n * (Number.isFinite(c.gap) ? c.gap ** 2 : 1)
      // Under ~20 apart is a shade of a colour already chosen.
      if (c.gap >= 20 && score > bestScore) {
        best = c
        bestScore = score
      }
    }
    if (!best) break
    const { r, g, b } = best
    chosen.push({ r: Math.round(r), g: Math.round(g), b: Math.round(b), a: 255 })
    for (const c of pool) c.gap = Math.min(c.gap, Math.hypot(c.r - r, c.g - g, c.b - b))
  }
  return chosen
}

function outline(path: TracePath, tolerance: number): Seg[] {
  const pts: Pt[] = []
  for (const s of path.segments) {
    if (s.type === 'Q' && s.x3 !== undefined && s.y3 !== undefined) {
      pts.push([(s.x1 + 2 * s.x2 + s.x3) / 4, (s.y1 + 2 * s.y2 + s.y3) / 4], [s.x3, s.y3])
    } else {
      pts.push([s.x2, s.y2])
    }
  }
  return smoothClosed(pts, tolerance)
}

export async function traceImage(dataUrl: string, opts: ImportOptions): Promise<Shape[]> {
  const img = await loadImage(dataUrl)
  // Colour clustering is the slow part and does not need full detail.
  const k = opts.traceMode === 'color' ? Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)) : 1
  const w = Math.max(1, Math.round(img.naturalWidth * k))
  const h = Math.max(1, Math.round(img.naturalHeight * k))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  if (opts.traceMode === 'ink') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
  }
  ctx.drawImage(img, 0, 0, w, h)
  const image = ctx.getImageData(0, 0, w, h)
  const px = image.data
  const tolerance = 0.5 + opts.smoothing * 3.5
  const base = { ltres: 0.5, qtres: 0.5, rightangleenhance: false, pathomit: Math.round(opts.speckle) }
  const compound = (layer: TracePath[], path: TracePath) => [
    ...outline(path, tolerance),
    ...path.holechildren.flatMap((i) => outline(layer[i], tolerance)),
  ]

  if (opts.traceMode === 'ink') {
    const luma = new Uint8ClampedArray(w * h)
    for (let i = 0; i < luma.length; i++) {
      const v = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]
      luma[i] = opts.invert ? 255 - v : v
    }
    const threshold = otsu(luma) + opts.inkBias
    luma.forEach((v, i) => {
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v <= threshold ? 0 : 255
      px[i * 4 + 3] = 255
    })
    const [ink, paper] = ImageTracer.imagedataToTracedata(image, {
      ...base,
      colorquantcycles: 1,
      pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
    }).layers
    const regions: Shape[] = []
    if (opts.fillEnclosed) {
      for (const path of paper) {
        const [x0, y0, x1, y1] = path.boundingbox
        const touchesEdge = x0 <= 1 || y0 <= 1 || x1 >= w - 1 || y1 >= h - 1
        if (path.isholepath || touchesEdge) continue
        const segs = compound(paper, path)
        if (segs.length) regions.push({ segs, fill: '#ffffff', stroke: null, colorKey: regions.length, role: 'region' })
      }
    }
    const lines: Shape[] = []
    for (const path of ink) {
      if (path.isholepath) continue
      const segs = compound(ink, path)
      if (segs.length) lines.push({ segs, fill: '#1a1a1a', stroke: null, colorKey: 0, role: 'ink' })
    }
    return [...regions, ...lines]
  }

  // Colour mode. Alpha is made binary so soft edges do not become their own colours.
  let hasTransparency = false
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) {
      px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0
      hasTransparency = true
    } else {
      px[i + 3] = 255
    }
  }
  const data = ImageTracer.imagedataToTracedata(image, {
    ...base,
    pal: [...pickColors(px, opts.colors), ...(hasTransparency ? [{ r: 0, g: 0, b: 0, a: 0 }] : [])],
    colorquantcycles: 3,
  })
  const shapes: Shape[] = []
  // Numbered by use, so distinct source colours get distinct swatches while they last.
  const keys = new Map<string, number>()
  data.layers.forEach((layer, index) => {
    const { r, g, b, a } = data.palette[index]
    if (a < 128) return
    const fill = rgbToHex(r, g, b)
    for (const path of layer) {
      if (path.isholepath) continue
      const [x0, y0, x1, y1] = path.boundingbox
      const isBackdrop = x0 <= 2 && y0 <= 2 && x1 >= w - 2 && y1 >= h - 2
      if (isBackdrop && opts.removeBackground) continue
      const segs = compound(layer, path)
      if (!segs.length) continue
      if (!keys.has(fill)) keys.set(fill, keys.size)
      shapes.push({ segs, fill, stroke: null, colorKey: keys.get(fill)!, role: 'shape' })
    }
  })
  return shapes
}
