import { mixHex } from '../../lib/color'
import { createNoise, createRng, fbm, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { ui, type Effect, type RenderEnv } from '../../poster/types'
import { Batch, loop, mod, polyline, TAU, flowAround } from './shared'

interface P {
  flow: string; lines: number; growth: number; hole: number; scale: number; amplitude: number; turbulence: number; rotate: number; drift: number
  segment: number; gap: number; dashPhase: number; thickness: number; highlight: number; multicolor: boolean; outline: boolean; outlineOpacity: number
}

const c = ui<P>()
const is = (...ids: string[]) => (p: P) => ids.includes(p.flow)
interface Line { points: Pt[]; closed: boolean; weight: number }

/** Closed outline around a polyline, `half` to each side, with square ends. */
function ribbon(points: Pt[], half: number): string {
  const left: Pt[] = []
  const right: Pt[] = []
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)]
    const [bx, by] = points[Math.min(points.length - 1, i + 1)]
    const len = Math.hypot(bx - ax, by - ay) || 1
    const nx = (-(by - ay) / len) * half
    const ny = ((bx - ax) / len) * half
    left.push([x + nx, y + ny])
    right.push([x - nx, y - ny])
  })
  return polyline([...left, ...right.reverse()], true)
}

/** Marching squares: one height map in, joined-up level lines out. */
function contours(height: (x: number, y: number) => number, W: number, H: number, step: number, levels: number[]): Line[] {
  const cols = Math.ceil(W / step) + 2
  const rows = Math.ceil(H / step) + 2
  const v = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) v[r * cols + q] = height((q - 0.5) * step, (r - 0.5) * step)
  const out: Line[] = []
  for (const level of levels) {
    // Each crossed cell edge has an id; cells link pairs of edges.
    const links = new Map<number, number[]>()
    const link = (a: number, b: number) => {
      for (const [from, to] of [[a, b], [b, a]]) {
        const list = links.get(from)
        if (list) list.push(to)
        else links.set(from, [to])
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let q = 0; q < cols - 1; q++) {
        const i = r * cols + q
        const [a, b, d, e] = [v[i] > level, v[i + 1] > level, v[i + cols + 1] > level, v[i + cols] > level]
        const cut: number[] = []
        if (a !== b) cut.push(i * 2)
        if (b !== d) cut.push((i + 1) * 2 + 1)
        if (d !== e) cut.push((i + cols) * 2)
        if (e !== a) cut.push(i * 2 + 1)
        if (cut.length === 2) link(cut[0], cut[1])
        else if (cut.length === 4) {
          if (a) { link(cut[0], cut[1]); link(cut[2], cut[3]) } else { link(cut[0], cut[3]); link(cut[1], cut[2]) }
        }
      }
    }
    const point = (id: number): Pt => {
      const i = id >> 1
      const down = id & 1
      const next = down ? i + cols : i + 1
      const t = (level - v[i]) / (v[next] - v[i] || 1)
      return [(i % cols - 0.5 + (down ? 0 : t)) * step, (Math.floor(i / cols) - 0.5 + (down ? t : 0)) * step]
    }
    const used = new Set<number>()
    const walk = (start: number) => {
      const ids = [start]
      used.add(start)
      for (let at = start; ;) {
        const next = links.get(at)!.find((n) => !used.has(n))
        if (next === undefined) break
        used.add(next)
        ids.push(next)
        at = next
      }
      return ids
    }
    // Open lines first, from their ends, then the loops.
    for (const pass of [1, 2]) {
      for (const [id, to] of links) {
        if (used.has(id) || (pass === 1 && to.length !== 1)) continue
        const points = walk(id).map(point)
        if (points.length > 5) out.push({ points: pass === 2 ? [...points, points[0]] : points, closed: pass === 2, weight: 1 })
      }
    }
  }
  return out
}

function trace(env: RenderEnv, p: P): Line[] {
  const { W, H, U, seed } = env
  const noise = createNoise(hashSeed(seed, 42))
  const reach = Math.hypot(W, H) / 2 + U * 0.05
  const [ox, oy] = loop(p.drift, 0.5)
  const k = 2 / (U * p.scale)
  const lines: Line[] = []

  if (p.flow === 'contours') {
    const levels = Array.from({ length: p.lines }, (_, i) => ((i + 0.5) / p.lines) * 1.5 - 0.75)
    return contours((x, y) => fbm(noise, x * k * 0.6 + ox, y * k * 0.6 + oy, 3), W, H, U / 75, levels)
  }
  if (p.flow === 'perlin') {
    const rng = createRng(hashSeed(seed, 43))
    const cell = U / Math.sqrt(p.lines * 9)
    const step = U * 0.012
    for (let gy = -1; gy * cell < H + cell; gy++) {
      for (let gx = -1; gx * cell < W + cell; gx++) {
        let [x, y] = [(gx + rng()) * cell, (gy + rng()) * cell]
        const n = 14 + Math.floor(rng() * 46)
        const points: Pt[] = [[x, y]]
        for (let i = 0; i < n; i++) {
          const a = fbm(noise, x * k * 0.4 + ox, y * k * 0.4 + oy, 2) * Math.PI * 1.6 + (p.rotate * Math.PI) / 180
          x += Math.cos(a) * step
          y += Math.sin(a) * step
          points.push([x, y])
        }
        lines.push({ points, closed: false, weight: 1 })
      }
    }
    return lines
  }

  const turn = (p.rotate * Math.PI) / 180
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const place = (x: number, y: number): Pt => [W / 2 + x * cos - y * sin, H / 2 + x * sin + y * cos]
  const hole = p.hole * U
  if (p.flow === 'dipole') {
    for (const side of [-1, 1]) {
      for (let i = 0; i < p.lines; i++) {
        // Dipole field line: r = L sin²θ. L grows geometrically outwards.
        const L = hole * 1.25 * p.growth ** i
        if (L > reach * 40) break
        let piece: Pt[] = []
        const steps = Math.min(2400, Math.max(120, Math.round(L / 4)))
        const flush = () => {
          if (piece.length > 1) lines.push({ points: piece, closed: false, weight: Math.min(1.6, 0.4 + L / U) })
          piece = []
        }
        for (let q = 0; q <= steps; q++) {
          const theta = (Math.PI * q) / steps
          const r = L * Math.sin(theta) ** 2
          if (r < hole || r > reach) flush()
          else piece.push(place(r * Math.cos(theta), side * r * Math.sin(theta)))
        }
        flush()
      }
    }
  } else if (p.flow === 'rings') {
    for (let i = 0; i < p.lines; i++) {
      const r = hole + ((i + (p.drift % 1)) / p.lines) * (reach - hole)
      const n = Math.max(48, Math.round((r * TAU) / (U * 0.02)))
      const points = Array.from({ length: n + 1 }, (_, q) => {
        const a = (q / n) * TAU
        const w = r * (1 + Math.sin(a * 3) * p.amplitude)
        return place(Math.cos(a) * w, Math.sin(a) * w)
      })
      lines.push({ points, closed: true, weight: Math.min(1.6, 0.4 + r / U) })
    }
  } else {
    const n = Math.ceil((reach * 2) / (U * 0.015))
    for (let i = 0; i < p.lines; i++) {
      const y = ((i + 0.5) / p.lines) * reach * 2 - reach
      lines.push({
        closed: false, weight: 1,
        points: Array.from({ length: n + 1 }, (_, q) => {
          const x = (q / n) * reach * 2 - reach
          return place(x, y + Math.sin((x / (U * p.scale)) * TAU - p.drift * TAU + i * 0.18) * p.amplitude * U)
        }),
      })
    }
  }
  return lines
}

export const field: Effect<P> = {
  label: 'Field lines',
  vector: true,
  defaults: {
    flow: 'dipole', lines: 16, growth: 1.3, hole: 0.09, scale: 0.8, amplitude: 0.05, turbulence: 0, rotate: 0, drift: 0,
    segment: 0.16, gap: 0.012, dashPhase: 0, thickness: 0.012, highlight: 0.22, multicolor: false, outline: true, outlineOpacity: 0.3,
  },
  layout: { style: 'none', position: 'bottom' },
  repels: true,
  controls: [
    c.choice('flow', 'Flow', { dipole: 'Magnetic', contours: 'Contours', perlin: 'Flow field', rings: 'Rings', waves: 'Waves' }, 3),
    c.slider('lines', 'Line count', 3, 60),
    c.slider('growth', 'Line spacing', 1.08, 2, 0.01, is('dipole')),
    c.slider('hole', 'Centre void', 0.01, 0.4, 0.01, is('dipole', 'rings')),
    c.slider('scale', 'Feature size', 0.15, 3, 0.05, is('contours', 'perlin', 'waves')),
    c.slider('amplitude', 'Wave height', 0, 0.3, 0.01, is('rings', 'waves')),
    c.slider('turbulence', 'Turbulence', 0, 1, 0.01),
    c.slider('rotate', 'Rotate', -90, 90, 1, (p) => p.flow !== 'contours', '°'),
    c.cycle('drift', 'Drift', (p) => p.flow !== 'dipole' || p.turbulence > 0),
    c.heading('Breaks'),
    c.slider('segment', 'Segment length', 0.02, 0.6, 0.01),
    c.slider('gap', 'Segment gap', 0, 0.08, 0.002),
    c.cycle('dashPhase', 'Break position'),
    c.heading('Line style'),
    c.slider('thickness', 'Thickness', 0.001, 0.05, 0.001),
    c.slider('highlight', 'Highlighted', 0, 1, 0.01),
    c.toggle('multicolor', 'Use every palette colour'),
    c.toggle('outline', 'Outline other segments'),
    c.slider('outlineOpacity', 'Outline strength', 0.05, 1, 0.05, (p) => p.outline),
  ],
  motion: [{ target: 'p:dashPhase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, seed } = env
    const half = (p.thickness * U) / 2
    const outlines: string[] = []
    const lit = new Batch()
    const swirl = createNoise(hashSeed(seed, 44))
    const [ox, oy] = loop(p.drift, 0.4)
    const f = 3 / U
    const settle = ([x, y]: Pt): Pt => {
      if (p.turbulence) {
        const reach = p.turbulence * U * 0.16
        const [a, b] = [fbm(swirl, x * f + ox, y * f + oy, 3), fbm(swirl, x * f + 40 + oy, y * f - 20 + ox, 3)]
        x += a * reach
        y += b * reach
      }
      return [x, y]
    }
    const lines = trace(env, p).flatMap((line): Line[] => {
      const points = line.points.map(settle)
      if (!env.repelling) return [{ ...line, points }]
      const pieces = flowAround(env, points)
      return pieces.map((x) => ({ ...line, points: x, closed: line.closed && pieces.length === 1 && x.length === points.length }))
    })
    lines.forEach((line, index) => {
      const { points } = line
      const at = [0]
      for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
      const length = at[at.length - 1]
      if (length < half) return
      // A short pattern of dashes repeats along the line, so sliding it by one period loops.
      const rng = createRng(hashSeed(seed, 41, index))
      const pattern = Array.from({ length: 6 }, () => ({
        long: p.segment * U * (0.45 + rng() * 1.1) * line.weight, lit: rng() < p.highlight, hue: Math.floor(rng() * pal.colors.length),
      }))
      const gap = p.gap * U
      const natural = pattern.reduce((sum, d) => sum + d.long + gap, 0)
      const period = line.closed ? length / Math.max(1, Math.round(length / natural)) : natural
      const fit = period / natural
      let cursor = 0
      const pointAt = (d: number): Pt => {
        while (cursor < points.length - 2 && at[cursor + 1] < d) cursor++
        const t = Math.min(1, Math.max(0, (d - at[cursor]) / (at[cursor + 1] - at[cursor] || 1)))
        const [a, b] = [points[cursor], points[cursor + 1]]
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      }
      let from = mod((p.dashPhase + rng()) * period, period) - period
      for (let i = 0; from < length; i++) {
        const dash = pattern[i % pattern.length]
        const to = from + dash.long * fit
        const [a, b] = [Math.max(0, from), Math.min(length, to)]
        from = to + gap * fit
        if (b - a <= half * 0.5) continue
        const n = Math.max(2, Math.ceil((b - a) / (U * 0.009)))
        const piece = Array.from({ length: n + 1 }, (_, q) => pointAt(a + ((b - a) * q) / n))
        if (piece.every(([x, y]) => x < -half || x > W + half || y < -half || y > H + half)) continue
        if (dash.lit) lit.add(p.multicolor ? pal.colors[dash.hue] : pal.accent, ribbon(piece, half))
        else if (p.outline) outlines.push(ribbon(piece, half))
      }
    })
    if (outlines.length) s.path(outlines.join(''), { stroke: mixHex(pal.ground, pal.fg, p.outlineOpacity), width: U * 0.0013 })
    lit.draw(s)
  },
}
