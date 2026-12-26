import { luminance } from '../../lib/color'
import { createNoise, createRng, fbm, hashSeed, shuffled } from '../../lib/random'
import type { Asset } from '../../lib/types'
import { drawAsset } from '../../poster/brand'
import { CanvasSurface } from '../../poster/surface'
import { drawCard, drawFreeText } from '../../poster/text'
import type { Effect, Params, RenderEnv } from '../../poster/types'

type P = Params['halftone']
/** Tone at a poster position: 0 leaves the ground bare, 1 is solid ink. */
type Tone = (x: number, y: number) => number

const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64)

const SAMPLE = 640
const samples = new WeakMap<Asset, Float32Array>()

/** Brightness of the uploaded artwork, cropped to fill a square. */
function assetTone(asset: Asset, env: RenderEnv): Float32Array {
  const cached = samples.get(asset)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SAMPLE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, SAMPLE, SAMPLE)
  if (asset.image) {
    const { naturalWidth: w, naturalHeight: h } = asset.image
    const k = SAMPLE / Math.min(w, h)
    ctx.drawImage(asset.image, (SAMPLE - w * k) / 2, (SAMPLE - h * k) / 2, w * k, h * k)
  } else {
    const k = (SAMPLE * 0.9) / 800
    const surface = new CanvasSurface(ctx, k)
    ctx.translate(SAMPLE / 2 / k, SAMPLE / 2 / k)
    drawAsset(surface, asset, '#ffffff', env.pal)
  }
  const data = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data
  const tone = new Float32Array(SAMPLE * SAMPLE)
  for (let i = 0; i < tone.length; i++) {
    tone[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255
  }
  samples.set(asset, tone)
  return tone
}

function makeTone(env: RenderEnv, p: P, area: { x: number; y: number; w: number; h: number }): Tone {
  const finish = (v: number) => {
    const t = Math.min(1, Math.max(0, (v - 0.5) * p.contrast + 0.5))
    return p.invert ? 1 - t : t
  }
  if (p.source === 'brand' && env.asset) {
    const map = assetTone(env.asset, env)
    const side = Math.max(area.w, area.h)
    const ox = area.x + (area.w - side) / 2
    const oy = area.y + (area.h - side) / 2
    return (x, y) => {
      const sx = Math.floor(((x - ox) / side) * SAMPLE)
      const sy = Math.floor(((y - oy) / side) * SAMPLE)
      if (sx < 0 || sy < 0 || sx >= SAMPLE || sy >= SAMPLE) return finish(1)
      return finish(map[sy * SAMPLE + sx])
    }
  }
  const noise = createNoise(hashSeed(env.seed, 51))
  const f = 1 / (env.U * 0.22 * p.textureScale)
  return (x, y) => {
    // Folds: noise warped by noise, creased with a ridge.
    const u = x * f
    const v = y * f
    const wx = fbm(noise, u * 0.7 + 3, v * 0.7, 2)
    const wy = fbm(noise, u * 0.7 - 8, v * 0.7 + 5, 2)
    const body = fbm(noise, u + wx * 2.2, v + wy * 2.2, 3)
    const crease = Math.abs(noise(u * 1.4 + wy * 3, v * 1.4 + wx * 3))
    return finish(0.62 + body * 0.55 - (crease < 0.12 ? (0.12 - crease) * 3 : 0))
  }
}

function drawCircles(env: RenderEnv, p: P) {
  const { s, W, H, U, pal, seed, textRect, text } = env
  const m = U * 0.08
  let top = m
  let bottom = H - m
  if (textRect && text.position === 'top') top = textRect.y + textRect.h + m * 0.6
  if (textRect && text.position === 'bottom') bottom = textRect.y - m * 0.6
  const cell = Math.min((W - m * 2) / p.cols, (bottom - top) / p.rows)
  const area = { w: cell * p.cols, h: cell * p.rows, x: (W - cell * p.cols) / 2, y: top + (bottom - top - cell * p.rows) / 2 }
  const tone = makeTone(env, p, area)
  const rng = createRng(hashSeed(seed, 52))
  const pitch = p.pitch * (U / 1080)
  const colors = p.multicolor ? pal.colors : [pal.accent]

  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const cx = area.x + (col + 0.5) * cell
      const cy = area.y + (row + 0.5) * cell
      const R = (cell / 2) * (1 - p.gap) * (1 - rng() * p.jitter * 0.7)
      const roll = rng()
      const color = colors[Math.floor(rng() * colors.length)]
      const [ox, oy] = [(rng() - 0.5) * p.scramble * area.w, (rng() - 0.5) * p.scramble * area.h]
      if (R < pitch) continue
      const arc = `A${R} ${R} 0 0 1`
      const clip =
        roll < p.halves / 2 ? `M${cx - R} ${cy}${arc} ${cx + R} ${cy}Z`
        : roll < p.halves ? `M${cx + R} ${cy}${arc} ${cx - R} ${cy}Z`
        : `M${cx - R} ${cy}${arc} ${cx + R} ${cy}${arc} ${cx - R} ${cy}Z`
      const d: string[] = []
      if (p.screen === 'bayer') {
        const size = pitch * 0.6
        for (let gy = Math.floor((cy - R) / size); gy * size < cy + R; gy++) {
          // Neighbouring pixels join into runs, which avoids hairline seams.
          let run = -1
          const last = Math.ceil((cx + R) / size)
          for (let gx = Math.floor((cx - R) / size); gx <= last; gx++) {
            const on = gx < last && tone((gx + 0.5) * size + ox, (gy + 0.5) * size + oy) > BAYER[(gy & 7) * 8 + (gx & 7)]
            if (on && run < 0) run = gx
            else if (!on && run >= 0) {
              d.push(`M${(run * size).toFixed(2)} ${(gy * size).toFixed(2)}h${((gx - run) * size).toFixed(2)}v${(size * 1.02).toFixed(2)}h${(-(gx - run) * size).toFixed(2)}z`)
              run = -1
            }
          }
        }
      } else {
        // A 45° screen shared by every circle, like one print seen through holes.
        const step = pitch * Math.SQRT1_2
        for (let gy = Math.floor((cy - R) / step); gy * step < cy + R + pitch; gy++) {
          for (let gx = Math.floor((cx - R) / step); gx * step < cx + R + pitch; gx++) {
            if ((gx + gy) & 1) continue
            const x = gx * step
            const y = gy * step
            if (Math.hypot(x - cx, y - cy) > R + pitch) continue
            const r = Math.sqrt(tone(x + ox, y + oy)) * pitch * 0.72
            if (r < pitch * 0.08) continue
            const q = r.toFixed(2)
            d.push(`M${(x - r).toFixed(1)} ${y.toFixed(1)}a${q} ${q} 0 1 0 ${(r * 2).toFixed(2)} 0a${q} ${q} 0 1 0 ${(-r * 2).toFixed(2)} 0`)
          }
        }
      }
      if (d.length) s.group({ clip }, () => s.path(d.join(''), { fill: color }))
    }
  }
}

function drawStripes(env: RenderEnv, p: P) {
  const { s, W, H, U, pal, seed } = env
  const noise = createNoise(hashSeed(seed, 55))
  const rng = createRng(hashSeed(seed, 56))
  const dark = pal.ground === pal.dark ? pal.light : pal.dark
  // Neutral second: colour, neutral, colour... reads as a printed pattern.
  const inks = [pal.colors[pal.colors.length > 1 && pal.colors[0] === pal.ground ? 1 : 0], dark, ...shuffled(pal.colors.slice(1), rng)]
    .slice(0, p.colors)
  const pitch = H / p.stripes
  const half = (pitch * p.thickness) / 2
  const k = (Math.PI * 2) / (p.wavelength * U)
  const phase = rng() * Math.PI * 2
  const rough = p.fray * U * 0.016
  const step = U / 420
  const gutter = p.gutter * W
  const gx = p.gutterX * W
  const spans: [number, number][] = gutter > 0 ? [[-20, gx - gutter / 2], [gx + gutter / 2, W + 20]] : [[-20, W + 20]]

  for (let i = -1; i <= p.stripes; i++) {
    const color = inks[((i % inks.length) + inks.length) % inks.length]
    const drift = rng() * 0.5
    const centre = (x: number) => (i + 0.5) * pitch + Math.sin(x * k + phase + drift) * p.amplitude * U
    spans.forEach(([from, to], side) => {
      if (to <= from) return
      const lane = i * 13.7 + side * 91
      const upper: string[] = []
      const lower: string[] = []
      const edge = (x: number, lift: number) =>
        fbm(noise, x * 0.008, lane + lift, 2) * half * 0.3 +
        // Mostly smooth, tearing in short bursts where the brush ran dry.
        fbm(noise, x * 0.05, lane + lift + 40, 4) * rough * (0.15 + Math.max(0, noise(x * 0.012, lane + lift + 70)) * 0.9)
      const n = Math.max(2, Math.ceil((to - from) / step))
      for (let j = 0; j <= n; j++) {
        const x = from + ((to - from) * j) / n
        upper.push(`${x.toFixed(1)} ${(centre(x) - half + edge(x, 0)).toFixed(1)}`)
        lower.unshift(`${x.toFixed(1)} ${(centre(x) + half + edge(x, 7)).toFixed(1)}`)
      }
      // Torn ends, visible at the gutter.
      const torn = (x: number, inward: number) => {
        const pts: string[] = []
        const teeth = Math.max(4, Math.round(half / 3))
        for (let j = 1; j < teeth; j++) {
          const y = centre(x) - half + (half * 2 * j) / teeth
          pts.push(`${(x + inward * Math.abs(noise(j * 1.7, lane + x)) * rough * 2.4).toFixed(1)} ${y.toFixed(1)}`)
        }
        return pts
      }
      const d = [...upper, ...torn(to, -1), ...lower, ...torn(from, 1).reverse()]
      s.path(`M${d.join('L')}Z`, { fill: color })

      // Dry-brush: thin slivers where bristles missed, and strays outside the edge.
      const slivers = Math.round(((to - from) / U) * 16 * p.bristles)
      const gaps: string[] = []
      const strays: string[] = []
      for (let j = 0; j < slivers; j++) {
        const len = U * (0.04 + rng() * 0.12)
        const x0 = from + rng() * Math.max(0, to - from - len)
        const outside = rng() < 0.18
        const v = outside ? (rng() < 0.5 ? -1 : 1) * (1.12 + rng() * 0.12) : (rng() * 2 - 1) * 0.72
        const thick = U * (0.0012 + rng() * 0.0022)
        const a: string[] = []
        const b: string[] = []
        for (let q = 0; q <= 16; q++) {
          const t = q / 16
          const x = x0 + len * t
          const y = centre(x) + v * half + noise(x * 0.03, lane + j) * 2
          const w = thick * Math.sin(t * Math.PI) * (1 + noise(x * 0.2, j) * 0.6)
          a.push(`${x.toFixed(1)} ${(y - w).toFixed(1)}`)
          b.unshift(`${x.toFixed(1)} ${(y + w).toFixed(1)}`)
        }
        ;(outside ? strays : gaps).push(`M${[...a, ...b].join('L')}Z`)
      }
      if (gaps.length) s.path(gaps.join(''), { fill: pal.ground })
      if (strays.length) s.path(strays.join(''), { fill: color })
    })
  }
}

const circles = (p: P) => p.style === 'circles'
const stripes = (p: P) => p.style === 'stripes'

export const halftone: Effect<'halftone'> = {
  id: 'halftone',
  label: 'Halftone & stripes',
  vector: true,
  defaults: {
    style: 'circles', source: 'texture', screen: 'dots', rows: 4, cols: 4, gap: 0, jitter: 0, halves: 0.35, scramble: 0,
    pitch: 9, contrast: 2.2, textureScale: 1, invert: false, multicolor: false,
    stripes: 12, amplitude: 0.014, wavelength: 0.36, thickness: 0.55, fray: 0.5, bristles: 0.6, colors: 2,
    gutter: 0.05, gutterX: 0.62, corner: 0.022,
  },
  text: { headline: 'Made by hand.\nPrinted in two inks.', sub: '', font: 'serif', align: 'left', position: 'bottom' },
  textStyle: 'card',
  controls: [
    { type: 'choice', key: 'style', label: 'Style', options: [{ value: 'circles', label: 'Circle grid' }, { value: 'stripes', label: 'Brush stripes' }] },
    { type: 'choice', key: 'source', label: 'Fill', when: circles, options: [{ value: 'texture', label: 'Texture' }, { value: 'brand', label: 'Your artwork' }] },
    { type: 'choice', key: 'screen', label: 'Screen', when: circles, options: [{ value: 'dots', label: 'Dots' }, { value: 'bayer', label: 'Bayer pixels' }] },
    { type: 'slider', key: 'rows', label: 'Rows', min: 1, max: 12, when: circles },
    { type: 'slider', key: 'cols', label: 'Columns', min: 1, max: 12, when: circles },
    { type: 'slider', key: 'gap', label: 'Gap', min: 0, max: 0.6, step: 0.01, when: circles },
    { type: 'slider', key: 'jitter', label: 'Radius jitter', min: 0, max: 1, step: 0.05, when: circles },
    { type: 'slider', key: 'halves', label: 'Half circles', min: 0, max: 1, step: 0.05, when: circles },
    { type: 'slider', key: 'scramble', label: 'Shuffle crops', min: 0, max: 1, step: 0.05, when: circles },
    { type: 'slider', key: 'pitch', label: 'Dot size', min: 5, max: 40, step: 0.5, when: circles },
    { type: 'slider', key: 'contrast', label: 'Contrast', min: 0.5, max: 6, step: 0.1, when: circles },
    { type: 'slider', key: 'textureScale', label: 'Texture size', min: 0.3, max: 4, step: 0.1, when: (p) => circles(p) && p.source === 'texture' },
    { type: 'toggle', key: 'invert', label: 'Invert', when: circles },
    { type: 'toggle', key: 'multicolor', label: 'Use every palette colour', when: circles },
    { type: 'slider', key: 'stripes', label: 'Stripes', min: 3, max: 30, when: stripes },
    { type: 'slider', key: 'thickness', label: 'Thickness', min: 0.1, max: 1, step: 0.01, when: stripes },
    { type: 'slider', key: 'amplitude', label: 'Wave height', min: 0, max: 0.1, step: 0.002, when: stripes },
    { type: 'slider', key: 'wavelength', label: 'Wave length', min: 0.1, max: 1.5, step: 0.01, when: stripes },
    { type: 'slider', key: 'fray', label: 'Frayed edges', min: 0, max: 2, step: 0.05, when: stripes },
    { type: 'slider', key: 'bristles', label: 'Dry brush', min: 0, max: 2, step: 0.05, when: stripes },
    { type: 'slider', key: 'colors', label: 'Stripe colours', min: 1, max: 6, when: stripes },
    { type: 'slider', key: 'gutter', label: 'Gutter', min: 0, max: 0.3, step: 0.01, when: stripes },
    { type: 'slider', key: 'gutterX', label: 'Gutter position', min: 0, max: 1, step: 0.01, when: (p) => stripes(p) && p.gutter > 0 },
    { type: 'slider', key: 'corner', label: 'Card corners', min: 0, max: 0.08, step: 0.002, when: stripes },
  ],
  ground: (p) => (p.style === 'stripes' ? 'accent' : 'dark'),
  render(env, p) {
    env.s.rect(0, 0, env.W, env.H, { fill: env.pal.ground })
    if (p.style === 'circles') drawCircles(env, p)
    else drawStripes(env, p)
  },
  overlay(env, p) {
    const { pal, text } = env
    if (p.style === 'circles' && text.position !== 'middle') {
      drawFreeText(env, pal.fg, null)
      return
    }
    // The stripes card is always centred, unless moved to the top.
    const centred = p.style === 'stripes' && text.position === 'bottom' ? { ...env, text: { ...text, position: 'middle' as const } } : env
    const fill = luminance(pal.light) > 0.4 ? pal.light : '#ffffff'
    drawCard(centred, { radius: p.corner * env.U, fill })
  },
}
