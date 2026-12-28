import { quantize } from 'gifenc'
import { hexChannels } from '../../lib/color'
import { createNoise, createRng, fbm, hashSeed } from '../../lib/random'
import type { Asset } from '../../lib/types'
import { drawAsset } from '../../poster/brand'
import { CanvasSurface } from '../../poster/surface'
import type { RenderEnv } from '../../poster/types'
import { TAU } from './shared'

/** The settings of Painterly grain that apply to an uploaded picture. */
export interface PaintingParams {
  fit: string; zoom: number; scale: number; density: number; levels: number; snap: string; crisp: number; ink: number
  texture: number; fray: number; patches: number; splatter: number; stipple: number; drift: number
}

type Rgb = [number, number, number]

/** The picture simplified into patches of paint, before any strokes. Kept while only the strokes move. */
interface Study {
  w: number
  h: number
  /** Study pixels per poster unit. The same at every export size, so each one gives the same painting. */
  k: number
  rgb: Float32Array
  /** 0 where there is no picture and the background is transparent. */
  alpha: Float32Array
  /** Direction along the shapes, as a doubled angle so opposite ways agree. Short where there is no clear direction. */
  along: Float32Array
  edge: Float32Array
  inks: Rgb[]
}

const studies = new WeakMap<Asset, Map<string, Study>>()
/** Largest study, in pixels. */
const AREA = 700_000

export function paintPicture(env: RenderEnv, asset: Asset, p: PaintingParams) {
  const { s, W, H, U, seed, pal } = env
  const study = studyOf(env, asset, p)
  s.pixels?.(W, H, (data, pw, ph, scale) => paint(data, pw, ph, scale, study, p, { W, H, U, seed, dark: hexChannels(pal.dark), light: hexChannels(pal.light) }), 2)
}

function studyOf(env: RenderEnv, asset: Asset, p: PaintingParams): Study {
  const { W, H, U, pal, palette, brand, clear } = env
  const key = JSON.stringify([
    W, H, p.fit, p.zoom, p.scale, p.levels, p.snap, p.crisp, brand.x, brand.y, clear, pal, p.snap === 'palette' && palette.map((c) => c.color),
  ])
  let known = studies.get(asset)
  if (!known) studies.set(asset, (known = new Map()))
  let study = known.get(key)
  if (study) return study

  const k = Math.min(1, Math.sqrt(AREA / (W * H)))
  const [w, h] = [Math.max(8, Math.round(W * k)), Math.max(8, Math.round(H * k))]
  const { rgba, ground } = rasterise(env, asset, p, w, h, k)
  const { rgb, alpha, inks } = simplify(rgba, p, env, ground)
  const radius = Math.max(1, U * 0.0062 * p.scale * k)
  kuwahara(rgb, w, h, Math.max(1, Math.round(radius)), p.crisp)
  kuwahara(rgb, w, h, Math.max(1, Math.round(radius / 2)), p.crisp)
  study = { w, h, k, rgb, alpha: clear ? alpha : alpha.fill(1), ...directions(rgb, w, h, Math.max(1, Math.round(radius * 1.4))), inks }
  if (known.size >= 4) known.delete(known.keys().next().value!)
  known.set(key, study)
  return study
}

function rasterise(env: RenderEnv, asset: Asset, p: PaintingParams, w: number, h: number, k: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { image } = asset
  const [iw, ih] = image ? [image.naturalWidth, image.naturalHeight] : [asset.width, asset.height]
  const [across, down] = [w / k / iw, h / k / ih]
  // Drawn marks keep a margin; photographs run to the edge.
  const fit = p.fit === 'fill' ? Math.max(across, down) : p.fit === 'center' ? 1 : Math.min(across, down) * (image ? 1 : 0.88)
  const size = fit * p.zoom * k
  const [cx, cy] = [w / 2 + env.brand.x * w, h / 2 + env.brand.y * h]
  if (image) {
    ctx.imageSmoothingQuality = 'high'
    // A picture of almost the page's shape covers it, or the background would show as a hairline.
    const snug = (n: number, full: number) => (Math.abs(n - full) < 2 ? full : n)
    const [dw, dh] = [snug(iw * size, w), snug(ih * size, h)]
    ctx.drawImage(image, cx - dw / 2, cy - dh / 2, dw, dh)
  } else {
    const surface = new CanvasSurface(ctx, 1)
    ctx.setTransform(size, 0, 0, size, cx, cy)
    drawAsset(surface, asset, env.pal.ground, env.pal)
  }
  return { rgba: ctx.getImageData(0, 0, w, h).data, ground: hexChannels(env.pal.ground) }
}

const lum = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114

/** Step 1: every colour becomes the closest of a small set, taken from the picture or the brand palette. */
function simplify(rgba: Uint8ClampedArray, p: PaintingParams, { pal, palette }: RenderEnv, ground: Rgb) {
  const n = rgba.length / 4
  const step = Math.max(1, Math.floor(n / 40_000))
  const seen: number[] = []
  for (let i = 0; i < n; i += step) if (rgba[i * 4 + 3] > 200) seen.push(i * 4)
  const snap = p.snap === 'palette'
  let inks: Rgb[]
  let [low, high] = [0, 255]
  if (snap) {
    const hexes = [...new Set([pal.dark, pal.light, ...pal.colors, ...palette.map((c) => c.color)])]
    inks = hexes.slice(0, Math.max(2, p.levels)).map(hexChannels)
    // The picture's own darkest and lightest tones are matched to the palette's.
    const tones = seen.map((o) => lum(rgba[o], rgba[o + 1], rgba[o + 2])).sort((a, b) => a - b)
    if (tones.length) [low, high] = [tones[Math.floor(tones.length * 0.02)], tones[Math.floor((tones.length - 1) * 0.98)]]
    if (high - low < 40) [low, high] = [0, 255]
  } else {
    const sample = new Uint8Array(Math.max(1, seen.length) * 4).fill(255)
    seen.forEach((o, i) => sample.set(rgba.subarray(o, o + 3), i * 4))
    inks = quantize(sample, Math.max(2, p.levels)).map((c) => [c[0], c[1], c[2]] as Rgb)
  }
  const inkTone = inks.map((c) => lum(...c))
  const [darkest, lightest] = [Math.min(...inkTone), Math.max(...inkTone)]
  const nearest = new Int16Array(32768).fill(-1)
  const find = (r: number, g: number, b: number) => {
    const t = lum(r, g, b)
    const want = snap ? darkest + Math.min(1, Math.max(0, (t - low) / (high - low))) * (lightest - darkest) : t
    let best = 0
    let least = Infinity
    inks.forEach((c, i) => {
      const dt = want - inkTone[i]
      // The brand palette is matched by hue first, or shapes would merge; the picture's own colours by tone.
      const [dr, dg, db] = [r - t - c[0] + inkTone[i], g - t - c[1] + inkTone[i], b - t - c[2] + inkTone[i]]
      const d = snap ? dt * dt + (dr * dr + dg * dg + db * db) * 1.4 : dt * dt * 3 + (dr * dr + dg * dg + db * db) * 0.6
      if (d < least) {
        least = d
        best = i
      }
    })
    return best
  }
  const rgb = new Float32Array(n * 3)
  const alpha = new Float32Array(n)
  for (let i = 0, o = 0, q = 0; i < n; i++, o += 4, q += 3) {
    const a = rgba[o + 3] / 255
    alpha[i] = a
    if (!a) {
      rgb.set(ground, q)
      continue
    }
    const code = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3)
    if (nearest[code] < 0) nearest[code] = find(rgba[o], rgba[o + 1], rgba[o + 2])
    const c = inks[nearest[code]]
    for (let j = 0; j < 3; j++) rgb[q + j] = ground[j] + (c[j] - ground[j]) * a
  }
  return { rgb, alpha, inks }
}

/**
 * Step 2, a Kuwahara filter: each pixel takes the average of whichever neighbouring corner
 * varies least, so flat areas merge while edges stay put. Works in place. Running totals
 * make it equally fast for any brush size.
 */
function kuwahara(rgb: Float32Array, w: number, h: number, r: number, crisp: number) {
  const wide = (w + 1) * 4
  const sums = new Float64Array(wide * (h + 1))
  for (let y = 0, i = 0; y < h; y++) {
    let ra = 0
    let rb = 0
    let rc = 0
    let rd = 0
    for (let x = 0, o = (y + 1) * wide + 4; x < w; x++, i += 3, o += 4) {
      const a = rgb[i]
      const b = rgb[i + 1]
      const c = rgb[i + 2]
      ra += a
      rb += b
      rc += c
      rd += a * a + b * b + c * c
      sums[o] = sums[o - wide] + ra
      sums[o + 1] = sums[o + 1 - wide] + rb
      sums[o + 2] = sums[o + 2 - wide] + rc
      sums[o + 3] = sums[o + 3 - wide] + rd
    }
  }
  // Weights by variance, looked up because raising to a power is slow.
  const power = 1 + crisp * 5
  const weights = Float64Array.from({ length: 2049 }, (_, n) => (1 / (1 + ((n / 2048) ** 2) * 4000)) ** power)
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 3) {
      let R = 0
      let G = 0
      let B = 0
      let total = 0
      for (let q = 0; q < 4; q++) {
        const x0 = q & 1 ? x : Math.max(0, x - r)
        const x1 = q & 1 ? Math.min(w, x + r + 1) : x + 1
        const y0 = q & 2 ? y : Math.max(0, y - r)
        const y1 = q & 2 ? Math.min(h, y + r + 1) : y + 1
        const size = (x1 - x0) * (y1 - y0)
        const a = y0 * wide + x0 * 4
        const b = y0 * wide + x1 * 4
        const c = y1 * wide + x0 * 4
        const d = y1 * wide + x1 * 4
        const mr = (sums[d] - sums[b] - sums[c] + sums[a]) / size
        const mg = (sums[d + 1] - sums[b + 1] - sums[c + 1] + sums[a + 1]) / size
        const mb = (sums[d + 2] - sums[b + 2] - sums[c + 2] + sums[a + 2]) / size
        const spread = Math.max(0, (sums[d + 3] - sums[b + 3] - sums[c + 3] + sums[a + 3]) / size - mr * mr - mg * mg - mb * mb)
        const weight = weights[Math.min(2048, Math.round(Math.sqrt(spread / 200000) * 2048))]
        R += mr * weight
        G += mg * weight
        B += mb * weight
        total += weight
      }
      rgb[i] = R / total
      rgb[i + 1] = G / total
      rgb[i + 2] = B / total
    }
  }
}

function boxBlur(from: Float32Array, w: number, h: number, r: number) {
  let source = from
  for (const [step, lines, length, jump] of [[1, h, w, w], [w, w, h, 1]]) {
    const out = new Float32Array(source.length)
    for (let line = 0; line < lines; line++) {
      const base = line * jump
      const last = base + (length - 1) * step
      let sum = source[base] * (r + 1)
      for (let i = 1; i <= r; i++) sum += source[Math.min(last, base + i * step)]
      for (let i = 0, at = base; i < length; i++, at += step) {
        out[at] = sum / (r * 2 + 1)
        sum += source[Math.min(last, at + (r + 1) * step)] - source[Math.max(base, at - r * step)]
      }
    }
    source = out
  }
  return source
}

/** Which way the shapes run at each point, and how strong the edge is there. */
function directions(rgb: Float32Array, w: number, h: number, r: number) {
  const n = w * h
  const tone = new Float32Array(n)
  for (let i = 0; i < n; i++) tone[i] = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) / 255
  let c2: Float32Array = new Float32Array(n)
  let s2: Float32Array = new Float32Array(n)
  let edge: Float32Array = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const gx = tone[i - w + 1] + 2 * tone[i + 1] + tone[i + w + 1] - tone[i - w - 1] - 2 * tone[i - 1] - tone[i + w - 1]
      const gy = tone[i + w - 1] + 2 * tone[i + w] + tone[i + w + 1] - tone[i - w - 1] - 2 * tone[i - w] - tone[i - w + 1]
      // The gradient's doubled angle, turned a quarter to run along the edge.
      c2[i] = gy * gy - gx * gx
      s2[i] = -2 * gx * gy
      edge[i] = Math.min(1, Math.hypot(gx, gy))
    }
  }
  c2 = boxBlur(boxBlur(c2, w, h, r * 2), w, h, r * 2)
  s2 = boxBlur(boxBlur(s2, w, h, r * 2), w, h, r * 2)
  edge = boxBlur(edge, w, h, 1)
  const along = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const size = Math.hypot(c2[i], s2[i])
    const sure = size / (size + 0.0015)
    along[i * 2] = size ? (c2[i] / size) * sure : 0
    along[i * 2 + 1] = size ? (s2[i] / size) * sure : 0
  }
  return { along, edge }
}

/** Hair marks of a dry brush: streaks along x, fine across y. */
const [HAIR_W, HAIR_H] = [256, 64]
const hairs = (() => {
  const noise = createNoise(4711)
  const out = new Float32Array(HAIR_W * HAIR_H)
  for (let y = 0; y < HAIR_H; y++) {
    for (let x = 0; x < HAIR_W; x++) out[y * HAIR_W + x] = Math.min(1, Math.max(0, 0.5 + noise(x * 0.045, y * 0.9) * 0.42 + noise(x * 0.16 + 60, y * 0.9 + 30) * 0.22))
  }
  return out
})()

/** The layers under and over the strokes, which do not move. */
interface Still {
  key: string
  under: Uint8ClampedArray
  shade: Float32Array
  dots: Uint8Array
  /** Strength of the ink outline, 0 to 255. */
  line: Uint8Array
}
const stills = new WeakMap<Study, Still>()

function stillOf(pw: number, ph: number, scale: number, study: Study, p: PaintingParams, unit: number, seed: number): Still {
  const key = [pw, ph, scale, seed, p.scale, p.fray, p.stipple, p.ink, p.texture].join()
  const known = stills.get(study)
  if (known?.key === key) return known
  const { w, h, k, rgb, alpha, edge } = study
  const [brush, spots] = [92, 94].map((n) => createNoise(hashSeed(seed, n)))
  const n = pw * ph
  const still: Still = { key, under: new Uint8ClampedArray(n * 4), shade: new Float32Array(n).fill(1), dots: new Uint8Array(n), line: new Uint8Array(n) }
  const { under, shade, dots, line } = still
  const toStudy = k / scale
  const f = 1 / (unit * scale * p.scale)
  // Outlines are pushed about by the brush.
  const reach = p.fray * 8 * unit * p.scale * k
  const clampTo = (v: number, max: number) => (v < 0 ? 0 : v > max ? max : Math.round(v))
  for (let py = 0, at = 0; py < ph; py++) {
    for (let px = 0; px < pw; px++, at++) {
      const x = px * f
      const y = py * f
      let sx = px * toStudy
      let sy = py * toStudy
      const here = clampTo(sy, h - 1) * w + clampTo(sx, w - 1)
      if (reach > 0) {
        sx += (brush(x * 0.06, y * 0.06) + brush(x * 0.21 + 9, y * 0.21) * 0.6) * reach
        sy += (brush(x * 0.06 + 50, y * 0.06 + 50) + brush(x * 0.21, y * 0.21 + 70) * 0.6) * reach
      }
      const i = clampTo(sy, h - 1) * w + clampTo(sx, w - 1)
      under[at * 4] = rgb[i * 3]
      under[at * 4 + 1] = rgb[i * 3 + 1]
      under[at * 4 + 2] = rgb[i * 3 + 2]
      if (alpha[i] <= 0.5) continue
      under[at * 4 + 3] = 255
      if (p.stipple > 0 && spots(x * 0.31 + 20, y * 0.31 + 60) > 1.02 - p.stipple * 0.55) dots[at] = 1
      if (p.ink > 0) {
        const v = (edge[here] - 0.34 + p.ink * 0.22 + brush(x * 0.09, y * 0.09) * 0.1) * 7
        if (v > 0) line[at] = Math.min(1, v) * Math.min(1, p.ink * 1.3) * 255
      }
      if (p.texture > 0) shade[at] = 1 + (spots(x * 0.42, y * 0.42) * 0.6 + fbm(brush, x * 0.05, y * 0.012, 2) * 0.4) * 0.24 * p.texture
    }
  }
  // Large exports are drawn once, so they are not worth the memory.
  if (n < 2_500_000) stills.set(study, still)
  return still
}

interface Stroke {
  data: Uint8ClampedArray; pw: number; ph: number; study: Study; toStudy: number
  cx: number; cy: number; cos: number; sin: number; long: number; thick: number
  r: number; g: number; b: number; warm: number; lift: number; strict: number
  /** Which hairs of the brush, how dry it is, and how thick the paint stands. */
  row: number; start: number; dry: number; relief: number
}

/** One stroke. This is the busiest code in the engine, so it visits only the pixels inside the stroke. */
function stamp({ data, pw, ph, study, toStudy, cx, cy, cos, sin, long, thick, r, g, b, warm, lift, strict, row, start, dry, relief }: Stroke) {
  const { rgb, w, h } = study
  const reach = (Math.abs(sin) * long + Math.abs(cos) * thick) / 2
  const y1 = Math.min(ph - 1, Math.floor(cy + reach))
  const [stepU, stepV] = [cos / long, -sin / thick]
  for (let py = Math.max(0, Math.ceil(cy - reach)); py <= y1; py++) {
    // Along this line u and v change steadily, so where they leave 0 to 1 is known in advance.
    const u0 = ((py - cy) * sin - cx * cos) / long + 0.5
    const v0 = ((py - cy) * cos + cx * sin) / thick + 0.5
    let from = 0
    let to = pw - 1
    if (Math.abs(stepU) > 1e-9) {
      from = Math.max(from, Math.min(-u0 / stepU, (1 - u0) / stepU))
      to = Math.min(to, Math.max(-u0 / stepU, (1 - u0) / stepU))
    }
    if (Math.abs(stepV) > 1e-9) {
      from = Math.max(from, Math.min(-v0 / stepV, (1 - v0) / stepV))
      to = Math.min(to, Math.max(-v0 / stepV, (1 - v0) / stepV))
    }
    const line = Math.min(h - 1, (py * toStudy + 0.5) | 0) * w
    for (let px = Math.ceil(from); px <= to; px++) {
      const u = u0 + px * stepU
      const v = v0 + px * stepV
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
      const o = (py * pw + px) * 4
      if (data[o + 3] === 0) continue
      const at = (line + Math.min(w - 1, (px * toStudy + 0.5) | 0)) * 3
      // Paint stops at the edge of its own patch.
      const off = 1 - (Math.abs(rgb[at] - r) + Math.abs(rgb[at + 1] - g) + Math.abs(rgb[at + 2] - b)) * strict
      if (off <= 0) continue
      const hair = hairs[((row + ((v * 22) | 0)) % HAIR_H) * HAIR_W + ((u * 150 + start) | 0)]
      // Ragged ends, soft sides, and paint that runs out along the way.
      let cover = (u - hair * 0.14) * 9
      const end = (1 - hair * 0.3 - u) * 6
      const side = (v < 0.5 ? v : 1 - v) * thick
      const load = (hair + 0.62 - u * dry) * 3.2
      if (end < cover) cover = end
      if (side < cover) cover = side
      if (load < cover) cover = load
      if (cover <= 0) continue
      const a = (cover > 1 ? 1 : cover) * off * 0.92
      const shade = lift * (1 + ((hair - 0.5) * 0.4 + (0.5 - v) * 0.12) * relief)
      data[o] += ((r + warm) * shade - data[o]) * a
      data[o + 1] += (g * shade - data[o + 1]) * a
      data[o + 2] += ((b - warm) * shade - data[o + 2]) * a
    }
  }
}

/** Step 3: strokes that follow the shapes, then splatter, ink and the tooth of the canvas. */
function paint(
  data: Uint8ClampedArray, pw: number, ph: number, scale: number, study: Study, p: PaintingParams,
  { W, H, U, seed, dark, light }: { W: number; H: number; U: number; seed: number; dark: Rgb; light: Rgb },
) {
  const { w, h, k, rgb, alpha, along, edge, inks } = study
  const unit = U / 1000
  const [wander, wear] = [91, 93].map((n) => createNoise(hashSeed(seed, n)))
  const toStudy = k / scale
  const near = (x: number, y: number) => {
    const ix = Math.round(x)
    const iy = Math.round(y)
    return (iy < 0 ? 0 : iy >= h ? h - 1 : iy) * w + (ix < 0 ? 0 : ix >= w ? w - 1 : ix)
  }

  const still = stillOf(pw, ph, scale, study, p, unit, seed)
  data.set(still.under)

  /* Strokes, broad ones first and the finest only where there is detail. */
  const strict = 1 / (340 - p.crisp * 280)
  const layers = p.density > 0 ? [{ size: 30, from: 0, to: 0.3 }, { size: 15, from: 0, to: 1 }, { size: 8, from: 0.06, to: 2 }] : []
  layers.forEach(({ size, from, to }, layer) => {
    const width = size * unit * p.scale
    const gap = (width * 0.95) / Math.sqrt(p.density)
    const [cols, rows] = [Math.ceil(W / gap) + 2, Math.ceil(H / gap) + 2]
    const rng = createRng(hashSeed(seed, 95, layer))
    const count = cols * rows
    const order = Uint32Array.from({ length: count }, (_, i) => i)
    // Laid down in random order, or the overlaps would look like roof tiles.
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const keep = order[i]
      order[i] = order[j]
      order[j] = keep
    }
    for (const cell of order) {
      const [jx, jy, jt, jl, jc, jh, jp] = [rng(), rng(), rng(), rng(), rng(), rng(), rng()]
      const X = ((cell % cols) - 1 + jx) * gap
      const Y = (Math.floor(cell / cols) - 1 + jy) * gap
      const i = near(X * k, Y * k)
      if (alpha[i] < 0.5 || edge[i] < from || edge[i] > to) continue
      // Where nothing guides the brush it follows a slow, wandering field.
      const free = wander((X / unit) * 0.0035, (Y / unit) * 0.0035) * TAU
      const loose = 1 - Math.hypot(along[i * 2], along[i * 2 + 1])
      const beat = Math.sin((p.drift + jp) * TAU)
      const turn = Math.atan2(along[i * 2 + 1] + Math.sin(free) * loose, along[i * 2] + Math.cos(free) * loose) / 2 + (jt - 0.5) * 0.35 + beat * 0.07
      const long = width * (2.4 + jl * 2.4) * (1 - Math.min(0.5, edge[i] * 0.8)) * scale
      const thick = width * scale
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
      const slide = beat * width * 0.45 * scale
      const [cx, cy] = [X * scale + cos * slide, Y * scale + sin * slide]
      const lift = 1 + (jc - 0.5) * 0.34
      // Every load of paint is a little warmer or cooler than the last.
      const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]
      const warm = (jl - 0.5) * (6 + lum(r, g, b) * 0.1)
      stamp({
        data, pw, ph, study, toStudy, cx, cy, cos, sin, long, thick, r, g, b, warm, lift, strict,
        row: Math.floor(jh * HAIR_H), start: jl * 100, dry: (0.12 + p.patches * 0.75) * 1.25, relief: 0.5 + p.texture,
      })
    }
  })

  /* Splatter: round drops flicked on in clusters. */
  if (p.splatter > 0) {
    const pigments = inks.length > 1 ? inks : [dark, light]
    const rng = createRng(hashSeed(seed, 96))
    const tries = Math.round(((W * H) / (unit * unit) / 260) * p.splatter)
    for (let n = 0; n < tries; n++) {
      const [X, Y, size, tint] = [rng() * W, rng() * H, rng(), rng()]
      const cluster = wander((X / unit) * 0.006 + 40, (Y / unit) * 0.006) + tint * 0.5
      if (cluster < 0.95 - p.splatter * 0.45) continue
      const color = pigments[Math.min(pigments.length - 1, Math.floor((wear((X / unit) * 0.004, (Y / unit) * 0.004 + 30) * 0.7 + 0.5 + (tint - 0.5) * 0.3) * pigments.length))] ?? pigments[0]
      const r = unit * p.scale * scale * (0.8 + size ** 7 * 8)
      const [cx, cy] = [X * scale, Y * scale]
      for (let py = Math.max(0, Math.floor(cy - r - 1)); py <= Math.min(ph - 1, cy + r + 1); py++) {
        for (let px = Math.max(0, Math.floor(cx - r - 1)); px <= Math.min(pw - 1, cx + r + 1); px++) {
          const a = Math.min(1, r + 0.5 - Math.hypot(px - cx, py - cy))
          if (a <= 0) continue
          const o = (py * pw + px) * 4
          if (!data[o + 3]) continue
          for (let j = 0; j < 3; j++) data[o + j] += (color[j] - data[o + j]) * a
        }
      }
    }
  }

  /* Stipple, ink line and canvas. */
  const { shade, dots, line } = still
  for (let i = 0, o = 0; o < data.length; i++, o += 4) {
    if (!data[o + 3]) continue
    if (dots[i]) {
      // Fine dots lean to the light side in shadow and to the dark side in light.
      const c = lum(data[o], data[o + 1], data[o + 2]) > 128 ? dark : light
      for (let j = 0; j < 3; j++) data[o + j] += (c[j] - data[o + j]) * 0.45
    }
    if (line[i]) for (let j = 0; j < 3; j++) data[o + j] += (dark[j] - data[o + j]) * (line[i] / 255)
    data[o] *= shade[i]
    data[o + 1] *= shade[i]
    data[o + 2] *= shade[i]
  }
}
