import { absolutize, normalize, parsePath } from 'path-data-parser'
import type { Matrix, Pt, Seg } from './types'

export interface Bounds {
  x0: number
  y0: number
  x1: number
  y1: number
}

export const emptyBounds = (): Bounds => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity })

export function growBounds(b: Bounds, x: number, y: number) {
  if (x < b.x0) b.x0 = x
  if (y < b.y0) b.y0 = y
  if (x > b.x1) b.x1 = x
  if (y > b.y1) b.y1 = y
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Parses any path data into M / L / C. Closing edges become explicit lines. */
export function pathToSegs(d: string): Seg[] {
  const out: Seg[] = []
  let start: Pt = [0, 0]
  let cur: Pt = [0, 0]
  for (const { key, data } of normalize(absolutize(parsePath(d)))) {
    if (data.some((n) => !Number.isFinite(n))) throw new Error('Path contains invalid numbers')
    if (key === 'M') {
      start = cur = [data[0], data[1]]
      out.push({ k: 'M', p: [data[0], data[1]] })
    } else if (key === 'L') {
      cur = [data[0], data[1]]
      out.push({ k: 'L', p: [data[0], data[1]] })
    } else if (key === 'C') {
      cur = [data[4], data[5]]
      out.push({ k: 'C', p: [data[0], data[1], data[2], data[3], data[4], data[5]] })
    } else if (key === 'Z') {
      if (Math.hypot(cur[0] - start[0], cur[1] - start[1]) > 1e-3) out.push({ k: 'L', p: [...start] })
      cur = start
    }
  }
  return out
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

export const segsToPath = (segs: Seg[]) => segs.map((s) => s.k + s.p.map(fmt).join(' ')).join('')

export function applyMatrix([a, b, c, d, e, f]: Matrix, x: number, y: number): Pt {
  return [a * x + c * y + e, b * x + d * y + f]
}

/** The result applies `n` first, then `m`. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y]
export const scale = (x: number, y = x): Matrix => [x, 0, 0, y, 0, 0]
export function rotate(deg: number): Matrix {
  const r = (deg * Math.PI) / 180
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]
}

/** Moves every coordinate pair, control points included. */
export function mapSegs(segs: Seg[], fn: (x: number, y: number) => Pt): Seg[] {
  return segs.map((s) => {
    if (s.k !== 'C') return { k: s.k, p: fn(s.p[0], s.p[1]) }
    const [a, b, c, d, e, f] = s.p
    return { k: 'C', p: [...fn(a, b), ...fn(c, d), ...fn(e, f)] }
  })
}

export function cubicAt(p0: Pt, p: number[], t: number): Pt {
  const u = 1 - t
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  return [a * p0[0] + b * p[0] + c * p[2] + d * p[4], a * p0[1] + b * p[1] + c * p[3] + d * p[5]]
}

export function segsBounds(segs: Seg[], into = emptyBounds()): Bounds {
  let cur: Pt = [0, 0]
  for (const s of segs) {
    if (s.k === 'C') {
      for (let i = 1; i <= 12; i++) {
        const [x, y] = cubicAt(cur, s.p, i / 12)
        growBounds(into, x, y)
      }
      cur = [s.p[4], s.p[5]]
    } else {
      growBounds(into, s.p[0], s.p[1])
      cur = [s.p[0], s.p[1]]
    }
  }
  return into
}

/** Splits a cubic into n equal-parameter pieces. */
export function splitCubic(p0: Pt, p: [number, number, number, number, number, number], n: number) {
  const pieces: [number, number, number, number, number, number][] = []
  let start = p0
  let rest = p
  for (let i = n; i > 1; i--) {
    const t = 1 / i
    const [x1, y1, x2, y2, x3, y3] = rest
    const ax = lerp(start[0], x1, t), ay = lerp(start[1], y1, t)
    const bx = lerp(x1, x2, t), by = lerp(y1, y2, t)
    const cx = lerp(x2, x3, t), cy = lerp(y2, y3, t)
    const dx = lerp(ax, bx, t), dy = lerp(ay, by, t)
    const ex = lerp(bx, cx, t), ey = lerp(by, cy, t)
    const mx = lerp(dx, ex, t), my = lerp(dy, ey, t)
    pieces.push([ax, ay, dx, dy, mx, my])
    start = [mx, my]
    rest = [ex, ey, cx, cy, x3, y3]
  }
  pieces.push(rest)
  return pieces
}

/** Ramer-Douglas-Peucker, iterative so long traces cannot overflow the stack. */
function simplifyOpen(points: Pt[], tolerance: number): Pt[] {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [i0, i1] = stack.pop()!
    const [ax, ay] = points[i0]
    const dx = points[i1][0] - ax
    const dy = points[i1][1] - ay
    const len = Math.hypot(dx, dy)
    let worst = 0
    let index = -1
    for (let i = i0 + 1; i < i1; i++) {
      const px = points[i][0] - ax
      const py = points[i][1] - ay
      const dist = len === 0 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / len
      if (dist > worst) {
        worst = dist
        index = i
      }
    }
    if (worst > tolerance) {
      keep[index] = 1
      stack.push([i0, index], [index, i1])
    }
  }
  return points.filter((_, i) => keep[i])
}

/** Turns a noisy closed pixel outline into a few long curves, keeping real corners sharp. */
export function smoothClosed(points: Pt[], tolerance: number): Seg[] {
  if (points.length < 3) return []
  let far = 0
  let best = -1
  points.forEach(([x, y], i) => {
    const d = Math.hypot(x - points[0][0], y - points[0][1])
    if (d > best) {
      best = d
      far = i
    }
  })
  const pts = [
    ...simplifyOpen(points.slice(0, far + 1), tolerance).slice(0, -1),
    ...simplifyOpen([...points.slice(far), points[0]], tolerance).slice(0, -1),
  ]
  const n = pts.length
  if (n < 3) return []
  const at = (i: number) => pts[(i + n) % n]
  const corner = pts.map((p, i) => {
    const a = at(i - 1)
    const b = at(i + 1)
    const turn = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0])
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 1
  })
  const tangent = (i: number): Pt => {
    const a = at(i - 1)
    const b = at(i + 1)
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  }
  const segs: Seg[] = [{ k: 'M', p: [...pts[0]] }]
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const q = at(i + 1)
    const j = (i + 1) % n
    if (corner[i] && corner[j]) {
      segs.push({ k: 'L', p: [...q] })
      continue
    }
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const chord: Pt = [(q[0] - p[0]) / (len || 1), (q[1] - p[1]) / (len || 1)]
    const t0 = corner[i] ? chord : tangent(i)
    const t1 = corner[j] ? chord : tangent(j)
    const h = len / 3
    segs.push({ k: 'C', p: [p[0] + t0[0] * h, p[1] + t0[1] * h, q[0] - t1[0] * h, q[1] - t1[1] * h, q[0], q[1]] })
  }
  return segs
}
