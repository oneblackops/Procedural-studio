import { multiply, rotate, translate } from '../../lib/geometry'
import { hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { ui, type Effect } from '../../poster/types'
import { Batch, dot, flowAround, mod, polyline, ramp, TAU } from './shared'

interface P {
  geometry: string; span: number; turn: number; spin: number; x: number; y: number; size: number; inner: number
  rays: number; rings: number; weight: number; gap: number; taper: number; stagger: number; wobble: number
  pulse: number; waves: number; phase: number; coloring: string
}

const c = ui<P>()
const is = (...ids: string[]) => (p: P) => ids.includes(p.geometry)

export const sunburst: Effect<P> = {
  label: 'Sunburst',
  vector: true,
  defaults: {
    geometry: 'arc', span: 180, turn: 0, spin: 0, x: 0.5, y: 0.94, size: 1.55, inner: 0.24,
    rays: 44, rings: 15, weight: 0.85, gap: 0.12, taper: -0.5, stagger: 0.5, wobble: 0,
    pulse: 0.35, waves: 1, phase: 0, coloring: 'ring',
  },
  layout: { style: 'free', align: 'left', position: 'top', size: 0.8 },
  tiles: true,
  repels: true,
  controls: [
    c.choice('geometry', 'Geometry', { arc: 'Halftone arc', fan: 'Segmented fan', dashes: 'Tapered dashes', ripples: 'Ripple rings' }, 2),
    c.slider('span', 'Arc span', 20, 360, 1, undefined, '°'),
    c.slider('turn', 'Direction', -180, 180, 1, undefined, '°'),
    c.slider('x', 'Centre across', -0.2, 1.2, 0.01),
    c.slider('y', 'Centre down', -0.2, 1.2, 0.01),
    c.slider('size', 'Reach', 0.3, 3.5, 0.05),
    c.slider('inner', 'Inner void', 0, 0.9, 0.01),
    c.cycle('spin', 'Spin'),
    c.heading('Rays and rings'),
    c.slider('rays', 'Rays', 3, 160),
    c.slider('rings', 'Rings', 1, 40),
    c.slider('weight', 'Weight', 0.05, 1.2, 0.01, is('arc', 'dashes', 'ripples')),
    c.slider('gap', 'Gap', 0, 0.9, 0.01, is('fan', 'dashes', 'ripples')),
    c.slider('taper', 'Taper', -1, 1, 0.05),
    c.slider('stagger', 'Stagger', 0, 1, 0.05),
    c.slider('wobble', 'Wobble', 0, 1, 0.01, is('ripples')),
    c.heading('Wave'),
    c.slider('pulse', 'Wave strength', 0, 1, 0.05),
    c.slider('waves', 'Waves', 0, 6, 0.5),
    c.cycle('phase', 'Travel'),
    c.heading('Colour'),
    c.choice('coloring', 'Colour by', { ring: 'Ring', ray: 'Ray', blend: 'Blend', mono: 'Accent' }, 4),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, seed } = env
    const [cx, cy] = [W * p.x, H * p.y]
    const outer = (U / 2) * p.size
    const inner = outer * p.inner
    const depth = outer - inner
    const closed = p.span >= 360
    const span = (p.span / 360) * TAU
    const step = span / p.rays
    // Upright brand marks and lines that bend round the brand need real page positions; the rest can simply be turned.
    const direct = env.repelling || env.tiling
    const twist = ((p.turn - 90) / 360 + p.spin) * TAU
    const from = (direct ? twist : 0) - span / 2
    const [ox, oy] = direct ? [cx, cy] : [0, 0]
    const at = (a: number, r: number): Pt => [ox + Math.cos(a) * r, oy + Math.sin(a) * r]
    const roll = (salt: number, i: number) => hashSeed(seed, salt, i) / 0x7fffffff
    const n = pal.colors.length
    const color = (ray: number, ring: number, t: number) =>
      p.coloring === 'mono' ? pal.accent
      : p.coloring === 'ray' ? pal.colors[mod(ray, n)]
      : p.coloring === 'blend' ? ramp(pal.colors, Math.round(t * 14) / 14)
      : pal.colors[mod(ring, n)]
    /** 1 at a crest, falling to 1 - strength in a trough. */
    const swell = (t: number) => 1 - p.pulse * (0.5 - 0.5 * Math.cos((t * p.waves - p.phase) * TAU))
    const thin = (t: number) => (p.taper >= 0 ? 1 - p.taper * t : 1 + p.taper * (1 - t))
    const batch = new Batch()
    const shape = (fill: string, points: Pt[]) => {
      if (env.repelling) {
        if (points.some((q) => env.blocked(...q))) return
        points = points.map((q) => env.push(...q))
      }
      batch.add(fill, polyline(points, true))
    }
    const arc = (a0: number, a1: number, r: number): Pt[] => {
      const k = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.06))
      return Array.from({ length: k + 1 }, (_, i) => at(a0 + ((a1 - a0) * i) / k, r))
    }

    const draw = () => {
      if (p.geometry === 'arc') {
        for (let j = 0; j < p.rings; j++) {
          const t = (j + 0.5) / p.rings
          const r = inner + depth * t
          const shift = j % 2 ? p.stagger : 0
          const most = Math.min(step * r, depth / p.rings) * 0.5
          for (let i = 0; i < p.rays; i++) {
            const a = from + (i + 0.5 + (closed ? shift : (shift - p.stagger / 2) * 0.98)) * step
            const size = most * p.weight * Math.max(0.05, thin(t)) * swell(t)
            let [x, y] = at(a, r)
            if (env.repelling) {
              if (env.blocked(x, y)) continue
              ;[x, y] = env.push(x, y)
            }
            if (env.tiling) env.glyph(x, y, size * 2.2, color(i, j, t))
            else batch.add(color(i, j, t), dot(x, y, Math.max(0.05, size)))
          }
        }
      } else if (p.geometry === 'fan') {
        const tint = (i: number, j: number, t: number) => color(i, j + i, p.rings > 1 ? t : i / Math.max(1, p.rays - 1))
        for (let i = 0; i < p.rays; i++) {
          const reach = 1 - p.stagger * (i % 2 ? 0.35 : 0) - p.stagger * roll(121, i) * 0.4
          const length = depth * reach * swell(p.waves ? i / p.rays : 0)
          const mid = from + (i + 0.5) * step
          for (let j = 0; j < p.rings; j++) {
            const [t0, t1] = [(j + (j ? p.gap * 0.5 : 0)) / p.rings, (j + 1 - (j < p.rings - 1 ? p.gap * 0.5 : 0)) / p.rings]
            const half = (t: number) => (step / 2) * (1 - p.gap) * Math.max(0.02, thin(t))
            const [r0, r1] = [inner + length * t0, inner + length * t1]
            if (env.tiling) {
              const r = (r0 + r1) / 2
              const [x, y] = at(mid, r)
              if (!env.blocked(x, y)) env.glyph(x, y, Math.min(r1 - r0, step * r) * 0.95, tint(i, j, (t0 + t1) / 2))
            } else shape(tint(i, j, (t0 + t1) / 2), [...arc(mid - half(t0), mid + half(t0), r0), ...arc(mid + half(t1), mid - half(t1), r1)])
          }
        }
      } else if (p.geometry === 'dashes') {
        for (let i = 0; i < p.rays; i++) {
          const a = from + (closed ? i : i + 0.5) * step
          const start = p.stagger * (i % 2 ? 0.5 : 0) + p.stagger * roll(122, i) * 0.5
          for (let j = 0; j < p.rings; j++) {
            // Dashes leave the rim as new ones start at the centre, fading at both ends.
            const t = mod(j + start + p.phase, p.rings) / p.rings
            const edge = p.rings > 1 ? Math.min(1, t * p.rings * 1.5, (1 - t) * p.rings * 1.5) : 1
            const r0 = inner + depth * t
            const length = (depth / p.rings) * (1 - p.gap) * edge * (1 - p.pulse * roll(123, i) * 0.7)
            const wide = Math.min(step, 0.5) * outer * 0.36 * p.weight * edge
            const [w0, w1] = p.taper >= 0 ? [1, 1 - p.taper] : [1 + p.taper, 1]
            const [q0, q1] = [at(a, r0), at(a, r0 + length)]
            const [nx, ny] = [-Math.sin(a) * wide * 0.5, Math.cos(a) * wide * 0.5]
            const fill = color(i, p.coloring === 'ring' ? i : j, p.coloring === 'blend' ? i / p.rays : t)
            if (env.tiling) {
              if (!env.blocked(...q0)) env.glyph(...env.push(...q0), wide * 2 + length * 0.3, fill)
            } else shape(fill, [[q0[0] + nx * w0, q0[1] + ny * w0], [q1[0] + nx * w1, q1[1] + ny * w1], [q1[0] - nx * w1, q1[1] - ny * w1], [q0[0] - nx * w0, q0[1] - ny * w0]])
          }
        }
      } else {
        // Rings travel a whole round of colours, so the loop closes.
        const move = p.phase * n
        const lobes = Math.max(2, Math.round(p.waves * 2) + 2)
        for (let q = -1; q < p.rings; q++) {
          const j = q - Math.floor(move)
          const t = (q + (move % 1) + 0.5) / p.rings
          if (t <= 0 || t >= 1) continue
          const edge = Math.min(1, t * p.rings, (1 - t) * p.rings)
          const r = inner + depth * t
          const width = (depth / p.rings) * p.weight * Math.max(0.03, thin(t)) * edge * (1 - p.pulse * (0.5 - 0.5 * Math.cos(t * p.waves * TAU)))
          const shift = p.stagger * roll(124, mod(j, n)) * TAU
          const pieces = p.gap > 0 ? Math.max(1, Math.round(p.rays / 4)) : 1
          let d = ''
          for (let i = 0; i < pieces; i++) {
            const a0 = from + (span * i) / pieces + (closed ? shift : 0)
            const a1 = a0 + (span / pieces) * (1 - p.gap)
            const k = Math.max(2, Math.ceil((a1 - a0) / 0.045))
            const line = Array.from({ length: k + 1 }, (_, q) => {
              const a = a0 + ((a1 - a0) * q) / k
              return at(a, r * (1 + p.wobble * 0.14 * Math.sin((a - shift) * lobes + t * 5)))
            })
            d += (env.repelling ? flowAround(env, line) : [line]).map((x) => polyline(x, closed && p.gap === 0 && !env.repelling)).join('')
          }
          if (d) s.path(d, { stroke: color(0, j, t), width, cap: p.gap > 0 ? 'round' : 'butt', join: 'round' })
        }
      }
      batch.draw(s)
    }
    if (direct) draw()
    else s.group({ matrix: multiply(translate(cx, cy), rotate((twist / TAU) * 360)) }, draw)
  },
}
