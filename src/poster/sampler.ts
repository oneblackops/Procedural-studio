import { mapSegs, cubicAt, rotate, scale, multiply, translate } from '../lib/geometry'
import { createNoise, fbm, hashSeed } from '../lib/random'
import { rgbToHex } from '../lib/color'
import type { Asset, Matrix, Pt, Seg } from '../lib/types'
import { drawAsset } from './brand'
import { CanvasSurface } from './surface'
import type { Pal, RenderEnv, Tone, ToneOptions } from './types'

/* ---------- silhouette ---------- */

const flatten = (segs: Seg[], detail = 10): Pt[][] => {
  const out: Pt[][] = []
  let line: Pt[] = []
  for (const s of segs) {
    if (s.k === 'M') {
      line = [s.p]
      out.push(line)
    } else if (s.k === 'L') line.push(s.p)
    else {
      const from = line[line.length - 1]
      for (let i = 1; i <= detail; i++) line.push(cubicAt(from, s.p, i / detail))
    }
  }
  return out
}

const area = (p: Pt[]) => p.reduce((sum, [x, y], i) => {
  const [a, b] = p[(i + 1) % p.length]
  return sum + x * b - a * y
}, 0)

const contains = (poly: Pt[], [x, y]: Pt) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

function reversed(sub: Seg[]): Seg[] {
  const ends: Pt[] = sub.map((s) => (s.k === 'C' ? [s.p[4], s.p[5]] : s.p))
  const out: Seg[] = [{ k: 'M', p: ends[ends.length - 1] }]
  for (let i = sub.length - 1; i > 0; i--) {
    const s = sub[i]
    out.push(s.k === 'C' ? { k: 'C', p: [s.p[2], s.p[3], s.p[0], s.p[1], ...ends[i - 1]] } : { k: 'L', p: ends[i - 1] })
  }
  return out
}

const silhouettes = new WeakMap<Asset, Seg[]>()

/**
 * The brand's whole outline as one path that fills correctly with the nonzero
 * rule: outer edges run one way, holes the other, so it works as a clip in
 * canvas, SVG and Lottie alike.
 */
export function silhouette(asset: Asset): Seg[] {
  const cached = silhouettes.get(asset)
  if (cached) return cached
  const out: Seg[] = []
  for (const shape of asset.shapes) {
    if (shape.fill) {
      const subs: Seg[][] = []
      for (const s of shape.segs) {
        if (s.k === 'M') subs.push([s])
        else subs[subs.length - 1].push(s)
      }
      const polys = subs.map((sub) => flatten(sub, 6)[0])
      subs.forEach((sub, i) => {
        if (sub.length < 2) return
        const depth = polys.filter((poly, j) => j !== i && contains(poly, polys[i][0])).length
        const wantsPositive = depth % 2 === 0
        out.push(...(area(polys[i]) > 0 === wantsPositive ? sub : reversed(sub)))
      })
    }
    if (shape.stroke) {
      // Line work has no area of its own, so each stretch becomes a thin capsule.
      const r = Math.max(2, (shape.strokeWidth ?? 4) / 2)
      for (const line of flatten(shape.segs, 6)) {
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i - 1], line[i]]
          const turn = Math.atan2(b[1] - a[1], b[0] - a[0])
          for (let k = 0; k < 10; k++) {
            const c = k < 5 ? b : a
            const angle = turn - Math.PI / 2 + (Math.PI * (k < 5 ? k : k - 1)) / 4
            out.push({ k: k ? 'L' : 'M', p: [c[0] + Math.cos(angle) * r, c[1] + Math.sin(angle) * r] })
          }
        }
      }
    }
  }
  silhouettes.set(asset, out)
  return out
}

/* ---------- distance field ---------- */

const GRID = 256
const SPAN = 1300

interface Field { d: Float32Array; depth: number }
const fields = new WeakMap<Asset, Field>()

/** Exact squared distance transform of one row or column (Felzenszwalb and Huttenlocher). */
function transform1d(f: Float32Array, n: number, out: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    v[++k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    out[q] = (q - v[k]) ** 2 + f[v[k]]
  }
}

function distances(inside: (i: number) => boolean): Float32Array {
  const g = Float32Array.from({ length: GRID * GRID }, (_, i) => (inside(i) ? 0 : 1e9))
  const f = new Float32Array(GRID)
  const out = new Float32Array(GRID)
  const v = new Int32Array(GRID)
  const z = new Float32Array(GRID + 1)
  for (let x = 0; x < GRID; x++) {
    for (let y = 0; y < GRID; y++) f[y] = g[y * GRID + x]
    transform1d(f, GRID, out, v, z)
    for (let y = 0; y < GRID; y++) g[y * GRID + x] = out[y]
  }
  for (let y = 0; y < GRID; y++) {
    f.set(g.subarray(y * GRID, (y + 1) * GRID))
    transform1d(f, GRID, out, v, z)
    g.set(out, y * GRID)
  }
  return g.map(Math.sqrt)
}

/** Rounds the field's creases, so neighbouring lines bend together. */
function blurred(source: Float32Array, r: number): Float32Array {
  let from = source
  for (const step of [1, GRID, 1, GRID]) {
    const to = new Float32Array(from.length)
    for (let line = 0; line < GRID; line++) {
      const base = step === 1 ? line * GRID : line
      const at = (i: number) => from[base + Math.min(GRID - 1, Math.max(0, i)) * step]
      let sum = 0
      for (let i = -r; i <= r; i++) sum += at(i)
      for (let i = 0; i < GRID; i++) {
        to[base + i * step] = sum / (r * 2 + 1)
        sum += at(i + r + 1) - at(i - r)
      }
    }
    from = to
  }
  return from
}

/** Which cells of the grid the brand covers. */
function drawnCells(asset: Asset) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = GRID
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const k = GRID / SPAN
  new CanvasSurface(ctx, 1).path(
    pathOf(mapSegs(silhouette(asset), (x, y) => [(x + SPAN / 2) * k, (y + SPAN / 2) * k])), { fill: '#000' })
  const px = ctx.getImageData(0, 0, GRID, GRID).data
  return (i: number) => px[i * 4 + 3] > 127
}

function fieldOf(asset: Asset): Field {
  const cached = fields.get(asset)
  if (cached) return cached
  const k = GRID / SPAN
  const drawn = drawnCells(asset)
  // Grow, then shrink back: notches between parts fill in, so nothing gets trapped there.
  const bridge = 85 * k
  const grown = distances(drawn)
  const back = distances((i) => grown[i] > bridge)
  const hit = (i: number) => drawn(i) || back[i] > bridge
  const outside = distances(hit)
  const inside = distances((i) => !hit(i))
  let depth = 0
  const d = outside.map((v, i) => {
    depth = Math.max(depth, inside[i])
    return (v - inside[i]) / k
  })
  const field = { d: blurred(d, 4), depth: depth / k }
  fields.set(asset, field)
  return field
}

const outlines = new WeakMap<Asset, Float32Array>()

/** Exact distance to the outline, for fitting things inside the brand's own shape. */
export function makeDistance(asset: Asset, matrix: Matrix) {
  let d = outlines.get(asset)
  if (!d) {
    const drawn = drawnCells(asset)
    const [outside, inside] = [distances(drawn), distances((i) => !drawn(i))]
    outlines.set(asset, (d = outside.map((v, i) => ((v - inside[i]) * SPAN) / GRID)))
  }
  const field = { d, depth: 0 }
  const size = Math.hypot(matrix[0], matrix[1]) || 1e-6
  const det = matrix[0] * matrix[3] - matrix[1] * matrix[2] || 1e-6
  return (x: number, y: number) => {
    const [dx, dy] = [x - matrix[4], y - matrix[5]]
    return sample(field, (matrix[3] * dx - matrix[2] * dy) / det, (matrix[0] * dy - matrix[1] * dx) / det) * size
  }
}

const pathOf = (segs: Seg[]) => segs.map((s) => s.k + s.p.map((n) => n.toFixed(2)).join(' ')).join('')

/** Signed distance in artwork units; negative inside. */
function sample(field: Field, x: number, y: number): number {
  const gx = ((x + SPAN / 2) / SPAN) * GRID - 0.5
  const gy = ((y + SPAN / 2) / SPAN) * GRID - 0.5
  const cx = Math.min(GRID - 1.001, Math.max(0, gx))
  const cy = Math.min(GRID - 1.001, Math.max(0, gy))
  const ix = Math.floor(cx)
  const iy = Math.floor(cy)
  const [u, v] = [cx - ix, cy - iy]
  const at = iy * GRID + ix
  const { d } = field
  const top = d[at] + (d[at + 1] - d[at]) * u
  const bottom = d[at + GRID] + (d[at + GRID + 1] - d[at + GRID]) * u
  return top + (bottom - top) * v + (Math.hypot(gx - cx, gy - cy) * SPAN) / GRID
}

/** Pushes points out of the brand and compresses what surrounds it, like flow around a stone. */
export function makePush(asset: Asset, matrix: Matrix, clearance: number): Pick<RenderEnv, 'push' | 'blocked'> {
  const field = fieldOf(asset)
  const size = Math.hypot(matrix[0], matrix[1]) || 1e-6
  const det = matrix[0] * matrix[3] - matrix[1] * matrix[2] || 1e-6
  const near = clearance * 0.35
  const depth = field.depth * size
  const step = 6
  const local = (x: number, y: number) => {
    const [dx, dy] = [x - matrix[4], y - matrix[5]]
    return [(matrix[3] * dx - matrix[2] * dy) / det, (matrix[0] * dy - matrix[1] * dx) / det] as const
  }
  const push = (x: number, y: number): [number, number] => {
    const [ax, ay] = local(x, y)
    const d = sample(field, ax, ay) * size
    if (d >= clearance) return [x, y]
    const gx = sample(field, ax + step, ay) - sample(field, ax - step, ay)
    const gy = sample(field, ax, ay + step) - sample(field, ax, ay - step)
    const nx = matrix[0] * gx + matrix[2] * gy
    const ny = matrix[1] * gx + matrix[3] * gy
    const len = Math.hypot(nx, ny)
    if (len < 1e-6) return [x, y]
    const target = near + ((Math.max(d, -depth) + depth) / (clearance + depth)) * (clearance - near)
    return [x + (nx / len) * (target - d), y + (ny / len) * (target - d)]
  }
  return { push, blocked: (x, y) => sample(field, ...local(x, y)) * size < clearance * -0.15 }
}

export function silhouettePath(asset: Asset, m: Matrix): string {
  return pathOf(mapSegs(silhouette(asset), (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]))
}

/** Where the brand sits when it leads the composition. */
export function brandMatrix(env: Pick<RenderEnv, 'W' | 'H' | 'U' | 'brand'>, asset: Asset, share: number): Matrix {
  const { W, H, U, brand } = env
  // Fit both directions, so wide wordmarks use the width and tall marks the height.
  const fit = Math.min((W * share) / asset.width, (H * share) / asset.height, (U * share * 1.25) / Math.min(asset.width, asset.height) || Infinity)
  return multiply(
    translate(W / 2 + brand.x * W, H / 2 + brand.y * H),
    multiply(rotate(brand.rotate), scale(Math.max(0.0001, fit * brand.scale))),
  )
}

/* ---------- tone and colour ---------- */

const SAMPLE = 512
interface Picture { tone: Float32Array; rgba: Uint8ClampedArray }
const pictures = new WeakMap<Asset, Picture>()

function pictureOf(asset: Asset, pal: Pal): Picture {
  const cached = pictures.get(asset)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SAMPLE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  if (asset.image) {
    const { naturalWidth: w, naturalHeight: h } = asset.image
    const k = SAMPLE / Math.max(w, h)
    ctx.drawImage(asset.image, (SAMPLE - w * k) / 2, (SAMPLE - h * k) / 2, w * k, h * k)
  } else {
    const surface = new CanvasSurface(ctx, SAMPLE / 800)
    ctx.translate(400, 400)
    drawAsset(surface, asset, '#ffffff', pal)
  }
  const rgba = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data
  const tone = new Float32Array(SAMPLE * SAMPLE)
  for (let i = 0; i < tone.length; i++) {
    const dark = 1 - (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255
    // Flat logos keep a minimum tone, or pale shapes would disappear.
    tone[i] = (rgba[i * 4 + 3] / 255) * (asset.image ? dark : 0.35 + 0.65 * dark)
  }
  const picture = { tone, rgba }
  pictures.set(asset, picture)
  return picture
}

function pictureIndex(env: RenderEnv, x: number, y: number, zoom: number): number {
  const side = env.U * 0.92 * zoom
  const sx = Math.floor(((x - env.W / 2 - env.brand.x * env.W) / side + 0.5) * SAMPLE)
  const sy = Math.floor(((y - env.H / 2 - env.brand.y * env.H) / side + 0.5) * SAMPLE)
  return sx < 0 || sy < 0 || sx >= SAMPLE || sy >= SAMPLE ? -1 : sy * SAMPLE + sx
}

export function makeTone(env: RenderEnv, o: ToneOptions): Tone {
  const finish = (v: number) => {
    const t = Math.min(1, Math.max(0, (v - 0.5) * o.contrast + 0.5))
    return o.invert ? 1 - t : t
  }
  if (o.source === 'brand' && env.asset) {
    const { tone } = pictureOf(env.asset, env.pal)
    return (x, y) => {
      const i = pictureIndex(env, x, y, o.scale)
      return i < 0 ? (o.invert ? 1 : 0) : finish(tone[i])
    }
  }
  const turn = o.phase * Math.PI * 2
  if (o.source === 'linear' || o.source === 'radial') {
    const a = (o.angle * Math.PI) / 180
    const [cx, cy] = [Math.cos(a), Math.sin(a)]
    const length = (o.source === 'radial' ? Math.hypot(env.W, env.H) : env.U * 1.2) * o.scale
    return (x, y) => {
      const [dx, dy] = [x - env.W / 2, y - env.H / 2]
      const d = o.source === 'radial' ? Math.hypot(dx, dy) : dx * cx + dy * cy
      return finish(0.5 + 0.5 * Math.cos((d / length) * Math.PI * 2 - turn))
    }
  }
  const noise = createNoise(hashSeed(env.seed, 51))
  const f = 1 / (env.U * 0.22 * o.scale)
  // Travelling around a circle in noise space brings the texture back to its start.
  const [ox, oy] = [(Math.cos(turn) - 1) * 0.45, Math.sin(turn) * 0.45]
  return (x, y) => {
    const u = x * f
    const v = y * f
    const wx = fbm(noise, u * 0.7 + 3 + ox, v * 0.7 + oy, 2)
    const wy = fbm(noise, u * 0.7 - 8 - oy, v * 0.7 + 5 + ox, 2)
    const body = fbm(noise, u + wx * 2.2, v + wy * 2.2, 3)
    const crease = Math.abs(noise(u * 1.4 + wy * 3, v * 1.4 + wx * 3))
    return finish(0.62 + body * 0.55 - (crease < 0.12 ? (0.12 - crease) * 3 : 0))
  }
}

export function pictureColor(env: RenderEnv, x: number, y: number, zoom: number): string | null {
  if (!env.asset) return null
  const { rgba } = pictureOf(env.asset, env.pal)
  const i = pictureIndex(env, x, y, zoom) * 4
  return i < 0 || rgba[i + 3] < 128 ? null : rgbToHex(rgba[i], rgba[i + 1], rgba[i + 2])
}
