import { mixHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import type { Gradient } from '../../poster/surface'
import { ui, type Effect } from '../../poster/types'
import { curve, TAU } from './shared'

interface P {
  path: string; count: number; width: number; frequency: number; amplitude: number; spread: number; angle: number; x: number; y: number
  twist: number; twistDepth: number; phase: number
  stops: number; gradAngle: number; gradShift: number; depth: number; gloss: boolean; glossiness: number; shadow: number
}

const c = ui<P>()

/** The place on a loop that is furthest from the rest of it. */
function clearest(at: (u: number) => Pt): number {
  const n = 180
  const points = Array.from({ length: n }, (_, i) => at(i / n))
  let [best, most] = [0, -1]
  for (let i = 0; i < n; i++) {
    let near = Infinity
    for (let k = 12; k <= n - 12; k++) {
      const [x, y] = points[(i + k) % n]
      near = Math.min(near, Math.hypot(x - points[i][0], y - points[i][1]))
    }
    if (near > most) [best, most] = [i, near]
  }
  return best / n
}

export const ribbons: Effect<P> = {
  label: 'Ribbons & tubes',
  vector: true,
  defaults: {
    path: 'lissajous', count: 2, width: 0.085, frequency: 2, amplitude: 0.78, spread: 0.35, angle: -18, x: 0.5, y: 0.47,
    twist: 0, twistDepth: 0.8, phase: 0,
    stops: 4, gradAngle: 60, gradShift: 0.5, depth: 0.6, gloss: true, glossiness: 0.6, shadow: 0.25,
  },
  layout: { style: 'none', align: 'left', position: 'bottom', size: 0.8 },
  controls: [
    c.choice('path', 'Path', { lissajous: 'Lissajous', rosette: 'Rosette', wave: 'Wave', coil: 'Coil' }),
    c.slider('count', 'Ribbons', 1, 8),
    c.slider('width', 'Thickness', 0.01, 0.35, 0.005),
    c.slider('frequency', 'Loops', 1, 8),
    c.slider('amplitude', 'Size', 0.1, 1.5, 0.01),
    c.slider('spread', 'Spread', 0, 1, 0.01, (p) => p.count > 1),
    c.slider('angle', 'Angle', -180, 180, 1, undefined, '°'),
    c.slider('x', 'Centre across', 0, 1, 0.01),
    c.slider('y', 'Centre down', 0, 1, 0.01),
    c.cycle('phase', 'Flow'),
    c.heading('Twist'),
    c.slider('twist', 'Twists', 0, 12),
    c.slider('twistDepth', 'Twist depth', 0, 1, 0.05, (p) => p.twist > 0),
    c.heading('Colour and light'),
    c.slider('stops', 'Gradient colours', 1, 6),
    c.slider('gradAngle', 'Gradient angle', 0, 360, 5, (p) => p.stops > 1, '°'),
    c.slider('gradShift', 'Colour shift per ribbon', 0, 1, 0.05, (p) => p.count > 1),
    c.slider('depth', 'Tube shading', 0, 1, 0.05),
    c.toggle('gloss', 'Glossy highlight'),
    c.slider('glossiness', 'Highlight strength', 0.05, 1, 0.05, (p) => p.gloss),
    c.slider('shadow', 'Shadow where they cross', 0, 1, 0.05),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'light',
  render({ s, W, H, U, pal, seed }, p) {
    const turn = (p.angle * Math.PI) / 180
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const open = p.path === 'wave' || p.path === 'coil'
    const long = Math.hypot(W, H) * 1.15 + p.width * U * 2
    const flow = p.phase * TAU
    const mirror = createRng(hashSeed(seed, 133))()
    const place = (x: number, y: number): Pt => [W * p.x + x * cos - y * sin, H * p.y + x * sin + y * cos]

    const paths = Array.from({ length: p.count }, (_, r) => {
      const rng = createRng(hashSeed(seed, 131, r))
      const [start, lean, tilt] = [createRng(hashSeed(seed, 132))() * TAU + r * p.spread * 1.7, rng(), rng() * TAU]
      const shift = p.count > 1 ? (r / (p.count - 1) - 0.5) * p.spread : 0
      const reach = p.amplitude * (1 - r * p.spread * 0.12)
      const along = (u: number, flow: number): Pt => {
        const a = u * TAU
        if (p.path === 'lissajous') {
          // The figure folds flat halfway between multiples of `cell`, so it sways about one instead of turning through.
          const cell = Math.PI / (p.frequency + 1)
          const sway = (Math.sin(flow + tilt) * 0.2 + (lean - 0.5) * 0.1 + shift * 0.2) * cell
          const x = Math.sin(a * p.frequency + sway) * reach * W * 0.5
          const y = Math.sin(a * (p.frequency + 1)) * reach * H * 0.42
          const rock = shift * 0.7 + (mirror - 0.5) * 0.5 + Math.sin(flow) * 0.1
          return place(x * Math.cos(rock) - y * Math.sin(rock), x * Math.sin(rock) + y * Math.cos(rock))
        }
        if (p.path === 'rosette') {
          const lobes = p.frequency + 1
          const radius = reach * U * 0.34 * (1 + 0.55 * Math.cos(a * lobes))
          const b = a + flow + shift + start
          return place(Math.cos(b) * radius, Math.sin(b) * radius)
        }
        const x = (u - 0.5) * long
        if (p.path === 'wave') {
          const y = Math.sin(a * p.frequency + start - flow) * 0.24 + Math.sin(a * (p.frequency * 0.5 + 0.5) + tilt) * 0.09 * (0.5 + lean)
          return place(x, y * reach * U + shift * U * 1.4)
        }
        const radius = reach * U * 0.24
        return place(x + Math.cos(a * p.frequency + start + flow) * radius, Math.sin(a * p.frequency + start + flow) * radius + shift * U * 1.4)
      }
      // The join of a loop is chosen on the still shape, so it keeps its place while the ribbon flows.
      return { at: (u: number) => along(u, flow), still: (u: number) => along(u, 0) }
    })

    // Each colour band runs the full gradient, so pieces meet without a seam.
    const colors = [...pal.colors, pal.accent].slice(0, Math.max(1, Math.min(p.stops, pal.colors.length)))
    const ga = (p.gradAngle * Math.PI) / 180
    const gl = (Math.abs(Math.cos(ga)) * W + Math.abs(Math.sin(ga)) * H) / 2
    const lit = p.depth > 0 || p.gloss
    const strips = lit ? 9 : 1
    const paint = (r: number, v: number, back: boolean): Gradient => {
      const wrap = [...colors, colors[0]]
      const tint = (hex: string) => {
        let out = mixHex(hex, '#000000', p.depth * (0.62 * Math.abs(v) ** 2.4) + (back ? 0.28 : 0))
        const shine = p.gloss ? p.glossiness * Math.exp(-(((v + 0.29) / 0.16) ** 2)) : 0
        out = mixHex(out, '#ffffff', p.depth * 0.1 * (1 - Math.abs(v)) + shine * (back ? 0.35 : 0.8))
        return out
      }
      const steps = colors.length > 1 ? colors.length * 2 : 1
      return {
        kind: 'linear', from: [W / 2 - Math.cos(ga) * gl, H / 2 - Math.sin(ga) * gl], to: [W / 2 + Math.cos(ga) * gl, H / 2 + Math.sin(ga) * gl],
        stops: Array.from({ length: steps + 1 }, (_, i) => {
          const k = ((i / steps) + r * p.gradShift * 0.5) % 1 * colors.length
          const n = Math.floor(k + 1e-6)
          return [i / steps, tint(mixHex(wrap[n], wrap[n + 1] ?? wrap[0], Math.max(0, k - n))), 1]
        }),
      }
    }

    // Short lengths laid down in order, so a ribbon passes over what it crosses. With twists they end
    // where the ribbon is edge on, which is where front turns to back.
    const least = open ? Math.max(10, p.frequency * 8) : Math.max(16, (p.frequency + 1) * 8)
    const pieces = p.twist ? Math.ceil(least / (p.twist * 4)) * p.twist * 4 : least
    const parts = paths.flatMap(({ at, still }, r) => {
      const first = p.path === 'lissajous' ? clearest(still) : 0
      return Array.from({ length: pieces }, (_, i) => ({ at: (u: number) => at(u + first), r, i }))
    })

    const nudge = 0.0005
    const spine = (at: (u: number) => Pt, u: number) => {
      const [a, b] = [at(u - nudge), at(u + nudge)]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const p = at(u)
      const n: Pt = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
      // How sharply it bends towards n: an edge further out than the bend's centre would fold over itself.
      const bend = ((a[0] + b[0] - 2 * p[0]) * n[0] + (a[1] + b[1] - 2 * p[1]) * n[1]) / (len / 2) ** 2
      return { p, n, bend }
    }
    const facing = (u: number) => Math.cos(u * p.twist * Math.PI * (open ? 1 : 2))
    const wide = (u: number) => (p.width * U * (p.twist ? 1 - p.twistDepth + p.twistDepth * Math.abs(facing(u)) : 1)) / 2
    const cache = new Map<string, Gradient>()

    for (const { at, r, i } of parts) {
      const span = 1 / pieces
      const edge = (v: number, stretch: number, reverse = false) => {
        const [points, tangents]: [Pt[], Pt[]] = [[], []]
        const off = (u: number): Pt => {
          const { p: [x, y], n, bend } = spine(at, u)
          let out = v * wide(u)
          if (out * bend > 0.96) out = 0.96 / bend
          return [x + n[0] * out, y + n[1] * out]
        }
        const step = (span * stretch) / 3
        for (let q = 0; q <= 3; q++) {
          const u = i * span + step * (reverse ? 3 - q : q)
          const [a, b] = [off(u - nudge), off(u + nudge)]
          const k = (step / (nudge * 2)) * (reverse ? -1 : 1)
          points.push(off(u))
          tangents.push([(b[0] - a[0]) * k, (b[1] - a[1]) * k])
        }
        return curve(points, tangents, reverse)
      }
      const band = (a: number, b: number, stretch: number) => `${edge(a, stretch)}${edge(b, stretch, true)}Z`
      if (p.shadow > 0) s.path(band(-1.16, 1.16, 1), { fill: '#000000', opacity: p.shadow * 0.32 })
      const back = p.twist > 0 && facing((i + 0.5) * span) < 0
      for (let q = 0; q < strips; q++) {
        const [a, b] = [-1 + (2 * q) / strips, -1 + (2 * (q + 1)) / strips]
        const v = strips > 1 ? (a + b) / 2 : 0
        const key = `${r} ${q} ${back}`
        let gradient = cache.get(key)
        if (!gradient) cache.set(key, (gradient = paint(r, v, back)))
        // Each strip runs a little under the next, and a little past the end.
        s.path(band(a, q < strips - 1 ? b + 0.06 : b, 1.06), { gradient })
      }
    }
  },
}
