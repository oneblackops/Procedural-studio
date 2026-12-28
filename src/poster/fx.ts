import { hexChannels, luminance } from '../lib/color'
import type { Swatch } from '../lib/types'
import { pickColor } from './colors'
import type { FxSettings, Pal } from './types'

/** Effects on the finished picture, one pixel at a time. Vector formats never pass through here. */

export const DEFAULT_FX: FxSettings = {
  screen: false, mode: 'bayer8', size: 6, angle: 45, contrast: 1.2, threshold: 0, mix: 1, color: 'mono', darkId: 'auto', lightId: 'auto',
  split: false, shift: 10, direction: 'radial', splitAngle: 0, falloff: 0.4,
}

export const fxOn = (fx: FxSettings) => (fx.screen && fx.mix > 0) || (fx.split && fx.shift > 0)

type Rgb = [number, number, number]

function bayer(n: number): Float32Array {
  let m = [[0]]
  while (m.length < n) {
    const k = m.length
    m = Array.from({ length: k * 2 }, (_, y) => Array.from({ length: k * 2 }, (_, x) =>
      m[y % k][x % k] * 4 + [[0, 2], [3, 1]][y < k ? 0 : 1][x < k ? 0 : 1]))
  }
  return Float32Array.from(m.flat(), (v) => (v + 0.5) / (n * n))
}
const BAYER = { bayer4: { n: 4, at: bayer(4) }, bayer8: { n: 8, at: bayer(8) } }

/** For a round dot: which share of a cell lies below each height, so tones print at their true weight. */
const dotShare = (() => {
  const n = 128
  const heights: number[] = []
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) heights.push(dotHeight((x + 0.5) / n, (y + 0.5) / n))
  heights.sort((a, b) => a - b)
  return Float32Array.from({ length: 257 }, (_, i) => heights[Math.min(heights.length - 1, Math.floor((i / 256) * heights.length))])
})()

function dotHeight(u: number, v: number) {
  return 0.5 - 0.25 * (Math.cos(u * Math.PI * 2) + Math.cos(v * Math.PI * 2))
}

const brightness = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114
const far = (r: number, g: number, b: number) => r * r * 2 + g * g * 4 + b * b * 3

/** Finds the two swatches that blend closest to a colour, and how much of the darker one is needed. */
function pairFinder(colors: Rgb[]) {
  // Remembered per colour, to 5 bits a channel. Filled only as needed.
  const known = new Int32Array(32768)
  return (r: number, g: number, b: number): number => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    if (known[key]) return known[key]
    let best = Infinity
    let found = 0
    for (let i = 0; i < colors.length; i++) {
      for (let j = i; j < colors.length; j++) {
        const [a, c] = [colors[i], colors[j]]
        const [x, y, z] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        const len = far(x, y, z)
        const t = len ? Math.min(1, Math.max(0, ((r - a[0]) * x * 2 + (g - a[1]) * y * 4 + (b - a[2]) * z * 3) / len)) : 0
        // Close pairs look smoother than distant ones that happen to average out the same.
        const d = far(a[0] + x * t - r, a[1] + y * t - g, a[2] + z * t - b) + len * t * (1 - t) * 0.25
        if (d < best) {
          best = d
          found = (1 << 24) | (i << 16) | (j << 8) | Math.round((1 - t) * 255)
        }
      }
    }
    return (known[key] = found)
  }
}

let finder: { key: string; find: ReturnType<typeof pairFinder> } | null = null

/** Average colour of square cells. Clear pixels do not count towards it. */
function averages(d: Uint8ClampedArray, w: number, h: number, cell: number) {
  const [cols, rows] = [Math.ceil(w / cell), Math.ceil(h / cell)]
  const out = new Float32Array(cols * rows * 4)
  const column = Int32Array.from({ length: w }, (_, x) => Math.min(cols - 1, Math.floor(x / cell)) * 4)
  for (let y = 0, i = 0; y < h; y++) {
    const row = Math.min(rows - 1, Math.floor(y / cell)) * cols * 4
    for (let x = 0; x < w; x++, i += 4) {
      const o = row + column[x]
      const a = d[i + 3]
      out[o] += d[i] * a
      out[o + 1] += d[i + 1] * a
      out[o + 2] += d[i + 2] * a
      out[o + 3] += a
    }
  }
  for (let o = 0; o < out.length; o += 4) {
    const a = out[o + 3]
    if (!a) continue
    out[o] /= a
    out[o + 1] /= a
    out[o + 2] /= a
  }
  return { cols, rows, out }
}

function screenFx(d: Uint8ClampedArray, w: number, h: number, scale: number, fx: FxSettings, pal: Pal, palette: Swatch[]) {
  const mono = fx.color === 'mono'
  const hexes = mono ? [pickColor(palette, fx.darkId) ?? pal.dark, pickColor(palette, fx.lightId) ?? pal.light] : [...new Set(palette.map((c) => c.color))].sort((a, b) => luminance(a) - luminance(b))
  const colors = hexes.map(hexChannels)
  const key = hexes.join()
  if (!mono && finder?.key !== key) finder = { key, find: pairFinder(colors) }
  const find = finder?.find
  const tune = (v: number) => (v - 127.5) * fx.contrast + 127.5 + fx.threshold * 127.5
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)
  // With two colours, the palette's own dark and light count as pure, or plain paper would come out speckled.
  const [low, high] = [pal.dark, pal.light].map((hex) => brightness(...hexChannels(hex)))
  const tone = (r: number, g: number, b: number) => clamp(tune(((brightness(r, g, b) - low) / Math.max(40, high - low)) * 255))
  const { mix } = fx
  const put = (i: number, r: number, g: number, b: number) => {
    d[i] += (r - d[i]) * mix
    d[i + 1] += (g - d[i + 1]) * mix
    d[i + 2] += (b - d[i + 2]) * mix
  }
  /** Fills `pair` with the darker colour, the lighter one, and the share of the darker. */
  const pair = [0, 0, 0]
  const split = (r: number, g: number, b: number) => {
    if (mono) {
      pair[0] = 0
      pair[1] = 1
      pair[2] = 1 - tone(r, g, b) / 255
      return
    }
    const code = find!(clamp(tune(r)), clamp(tune(g)), clamp(tune(b)))
    pair[0] = (code >> 16) & 255
    pair[1] = (code >> 8) & 255
    pair[2] = (code & 255) / 255
  }

  if (fx.mode === 'dots' || fx.mode === 'lines') {
    const cell = Math.max(2, fx.size * scale)
    // Tones are averaged over half a cell, then blended, so dots come out whole.
    const step = Math.max(1, cell / 2)
    const { cols, rows, out } = averages(d, w, h, step)
    const a = (fx.angle * Math.PI) / 180
    const [cos, sin] = [Math.cos(a) / cell, Math.sin(a) / cell]
    const round = fx.mode === 'dots'
    // One pixel of softness along every edge.
    const soft = round ? cell / 1.6 : cell / 2
    const [cx, cy] = [w / 2, h / 2]
    for (let y = 0, i = 0; y < h; y++) {
      const gy = Math.min(rows - 1, Math.max(0, (y + 0.5) / step - 0.5))
      const y0 = Math.floor(gy)
      const v = gy - y0
      const top = y0 * cols
      const low = Math.min(rows - 1, y0 + 1) * cols
      for (let x = 0; x < w; x++, i += 4) {
        if (!d[i + 3]) continue
        const gx = Math.min(cols - 1, Math.max(0, (x + 0.5) / step - 0.5))
        const x0 = Math.floor(gx)
        const u = gx - x0
        const x1 = Math.min(cols - 1, x0 + 1)
        const p = (top + x0) * 4
        const q = (top + x1) * 4
        const r = (low + x0) * 4
        const s = (low + x1) * 4
        // Cells with nothing in them have no colour to lend.
        const wp = out[p + 3] && (1 - u) * (1 - v)
        const wq = out[q + 3] && u * (1 - v)
        const wr = out[r + 3] && (1 - u) * v
        const ws = out[s + 3] && u * v
        const sum = wp + wq + wr + ws || 1
        const at = (k: number) => (out[p + k] * wp + out[q + k] * wq + out[r + k] * wr + out[s + k] * ws) / sum
        split(at(0), at(1), at(2))
        const px = x - cx
        const py = y - cy
        const along = py * cos - px * sin
        let height: number
        let level = pair[2]
        if (round) {
          height = dotHeight(px * cos + py * sin, along)
          level = dotShare[Math.round(level * 256)]
        } else height = Math.abs((along - Math.floor(along)) * 2 - 1)
        // Pure tones stay pure, without specks at the cell centres.
        const ink = pair[2] < 0.004 ? 0 : pair[2] > 0.996 ? 1 : Math.min(1, Math.max(0, (level - height) * soft + 0.5))
        const dark = colors[pair[0]]
        const light = colors[pair[1]]
        put(i, light[0] + (dark[0] - light[0]) * ink, light[1] + (dark[1] - light[1]) * ink, light[2] + (dark[2] - light[2]) * ink)
      }
    }
    return
  }

  // Whole pixels only, or cells of uneven width would show as a pattern of their own.
  const cell = Math.max(1, Math.round(fx.size * scale))
  const { cols, rows, out } = averages(d, w, h, cell)
  const chosen = new Uint8Array(cols * rows)
  if (fx.mode === 'floyd') {
    const wide = (cols + 2) * 3
    let [now, next] = [new Float32Array(wide), new Float32Array(wide)]
    for (let y = 0; y < rows; y++) {
      // Every other row runs backwards, which avoids diagonal streaks.
      const dir = y % 2 ? -1 : 1
      for (let n = 0; n < cols; n++) {
        const x = dir > 0 ? n : cols - 1 - n
        const o = (y * cols + x) * 4
        if (!out[o + 3]) continue
        const e = (x + 1) * 3
        let best = 0
        let [er, eg, eb] = [0, 0, 0]
        if (mono) {
          const v = tone(out[o], out[o + 1], out[o + 2]) + now[e]
          best = v > 127.5 ? 1 : 0
          er = v - best * 255
        } else {
          const r = clamp(tune(out[o])) + now[e]
          const g = clamp(tune(out[o + 1])) + now[e + 1]
          const b = clamp(tune(out[o + 2])) + now[e + 2]
          let near = Infinity
          for (let k = 0; k < colors.length; k++) {
            const c = colors[k]
            const dist = far(r - c[0], g - c[1], b - c[2])
            if (dist < near) {
              near = dist
              best = k
            }
          }
          const c = colors[best]
          // Colours outside the palette's reach would otherwise pile up error without end.
          er = Math.min(96, Math.max(-96, r - c[0]))
          eg = Math.min(96, Math.max(-96, g - c[1]))
          eb = Math.min(96, Math.max(-96, b - c[2]))
        }
        chosen[y * cols + x] = best
        const [ahead, behind] = [e + dir * 3, e - dir * 3]
        for (let k = 0; k < 3; k++) {
          const err = k === 0 ? er : k === 1 ? eg : eb
          now[ahead + k] += err * 0.4375
          next[behind + k] += err * 0.1875
          next[e + k] += err * 0.3125
          next[ahead + k] += err * 0.0625
        }
      }
      ;[now, next] = [next, now]
      next.fill(0)
    }
  } else {
    const { n, at } = BAYER[fx.mode]
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const o = (y * cols + x) * 4
        split(out[o], out[o + 1], out[o + 2])
        chosen[y * cols + x] = pair[2] > at[(y % n) * n + (x % n)] ? pair[0] : pair[1]
      }
    }
  }
  for (let y = 0, i = 0; y < h; y++) {
    const row = Math.floor(y / cell) * cols
    for (let x = 0; x < w; x++, i += 4) {
      if (!d[i + 3]) continue
      const c = colors[chosen[row + Math.floor(x / cell)]]
      put(i, c[0], c[1], c[2])
    }
  }
}

let spare = new Uint8ClampedArray(0)
/** A copy in memory that is used again, so a video does not leave a pile of large buffers behind. */
function copyOf(d: Uint8ClampedArray) {
  if (spare.length !== d.length) spare = new Uint8ClampedArray(d.length)
  spare.set(d)
  return spare
}

/** Slides red one way and blue the other. Green stays, so the picture keeps its place. */
function splitFx(d: Uint8ClampedArray, w: number, h: number, scale: number, fx: FxSettings) {
  const from = copyOf(d)
  const reach = fx.shift * scale
  const a = (fx.splitAngle * Math.PI) / 180
  const lx = Math.cos(a) * reach
  const ly = Math.sin(a) * reach
  const radial = fx.direction === 'radial'
  const cx = (w - 1) / 2
  const cy = (h - 1) / 2
  const corner = Math.hypot(cx, cy) || 1
  const power = radial ? 0.5 + fx.falloff * 3.5 : fx.falloff * 4
  // Strength by distance from the centre, looked up instead of worked out per pixel.
  const weights = Float32Array.from({ length: 1025 }, (_, i) => (i / 1024) ** power)
  const row = w * 4
  // One channel between pixels, multiplied by its own opacity, which is left in `alpha`.
  let alpha = 0
  const sample = (x: number, y: number, k: number) => {
    x = x < 0 ? 0 : x > w - 1 ? w - 1 : x
    y = y < 0 ? 0 : y > h - 1 ? h - 1 : y
    const x0 = x | 0
    const y0 = y | 0
    const u = x - x0
    const v = y - y0
    const p = y0 * row + x0 * 4
    const q = x0 < w - 1 ? p + 4 : p
    const down = y0 < h - 1 ? row : 0
    const wp = (1 - u) * (1 - v) * from[p + 3]
    const wq = u * (1 - v) * from[q + 3]
    const wr = (1 - u) * v * from[p + down + 3]
    const ws = u * v * from[q + down + 3]
    alpha = wp + wq + wr + ws
    return from[p + k] * wp + from[q + k] * wq + from[p + down + k] * wr + from[q + down + k] * ws
  }
  for (let y = 0, i = 0; y < h; y++) {
    const dy = y - cy
    for (let x = 0; x < w; x++, i += 4) {
      const dx = x - cx
      const r = Math.sqrt(dx * dx + dy * dy)
      const weight = weights[((r / corner) * 1024 + 0.5) | 0]
      const k = radial ? (reach * weight) / (r || 1) : weight
      const ox = (radial ? dx : lx) * k
      const oy = (radial ? dy : ly) * k
      if (Math.abs(ox) + Math.abs(oy) < 0.02) continue
      const red = sample(x - ox, y - oy, 0)
      const redA = alpha
      const blue = sample(x + ox, y + oy, 2)
      const blueA = alpha
      const greenA = from[i + 3]
      const most = Math.max(redA, greenA, blueA)
      if (!most) continue
      d[i] = red / most
      d[i + 1] = (from[i + 1] * greenA) / most
      d[i + 2] = blue / most
      d[i + 3] = most
    }
  }
}

/** Runs the chosen effects over a finished canvas. `scale` is device pixels per poster unit. */
export function applyFx(ctx: CanvasRenderingContext2D, scale: number, fx: FxSettings, pal: Pal, palette: Swatch[]) {
  if (!fxOn(fx)) return
  const { width, height } = ctx.canvas
  const image = ctx.getImageData(0, 0, width, height)
  // The split comes last, so its coloured edges are not dithered away.
  if (fx.screen && fx.mix > 0) screenFx(image.data, width, height, scale, fx, pal, palette)
  if (fx.split && fx.shift > 0) splitFx(image.data, width, height, scale, fx)
  ctx.putImageData(image, 0, 0)
}
