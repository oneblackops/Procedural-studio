import { mixHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { ui, type Effect } from '../../poster/types'
import { Batch, curve, dot, ramp, TAU } from './shared'

interface P {
  shape: string; size: number; x: number; y: number; tube: number; tilt: number; roll: number; spin: number; perspective: number
  lat: number; lon: number; weight: number; lineOpacity: number; backOpacity: number; dash: number; coloring: string
  node: string; nodeShare: number; nodeSize: number; glow: number
  backdrop: string; backdropStrength: number; body: number
}

type Vec = [number, number, number]
const c = ui<P>()

export const wireframe: Effect<P> = {
  label: 'Wireframe sphere',
  vector: true,
  defaults: {
    shape: 'sphere', size: 1, x: 0.5, y: 0.5, tube: 0.42, tilt: 24, roll: -18, spin: 0, perspective: 0.25,
    lat: 11, lon: 14, weight: 2, lineOpacity: 0.9, backOpacity: 0.25, dash: 0, coloring: 'two',
    node: 'glow', nodeShare: 0.35, nodeSize: 1, glow: 0.6,
    backdrop: 'mesh', backdropStrength: 0.45, body: 0.35,
  },
  layout: { style: 'none', align: 'left', position: 'bottom', size: 0.8 },
  tiles: true,
  controls: [
    c.choice('shape', 'Shape', { sphere: 'Sphere', torus: 'Torus' }),
    c.slider('size', 'Size', 0.2, 2.5, 0.05),
    c.slider('tube', 'Tube thickness', 0.08, 0.9, 0.01, (p) => p.shape === 'torus'),
    c.slider('x', 'Centre across', 0, 1, 0.01),
    c.slider('y', 'Centre down', 0, 1, 0.01),
    c.slider('tilt', 'Tilt', -90, 90, 1, undefined, '°'),
    c.slider('roll', 'Roll', -90, 90, 1, undefined, '°'),
    c.cycle('spin', 'Spin'),
    c.slider('perspective', 'Perspective', 0, 0.6, 0.01),
    c.heading('Lines'),
    c.slider('lat', 'Latitude lines', 1, 40),
    c.slider('lon', 'Longitude lines', 2, 60),
    c.slider('weight', 'Line weight', 0, 8, 0.1),
    c.slider('dash', 'Dash length', 0, 40),
    c.slider('lineOpacity', 'Front strength', 0, 1, 0.05),
    c.slider('backOpacity', 'Back strength', 0, 1, 0.05),
    c.choice('coloring', 'Line colour', { mono: 'Neutral', two: 'Two-tone', palette: 'Palette' }),
    c.heading('Nodes'),
    c.choice('node', 'Node dots', { none: 'None', solid: 'Solid', glow: 'Glowing' }),
    c.slider('nodeShare', 'Node amount', 0, 1, 0.01, (p) => p.node !== 'none'),
    c.slider('nodeSize', 'Node size', 0.3, 6, 0.1, (p) => p.node !== 'none'),
    c.slider('glow', 'Glow', 0.05, 1, 0.05, (p) => p.node === 'glow'),
    c.heading('Behind it'),
    c.choice('backdrop', 'Backdrop', { plain: 'Plain', halo: 'Halo', mesh: 'Mesh gradient' }),
    c.slider('backdropStrength', 'Backdrop strength', 0.05, 1, 0.05, (p) => p.backdrop !== 'plain'),
    c.slider('body', 'Shaded body', 0, 1, 0.05, (p) => p.shape === 'sphere'),
  ],
  motion: [{ target: 'p:spin', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, seed } = env
    const [cx, cy] = [W * p.x, H * p.y]
    const R = U * 0.38 * p.size
    const page = `M0 0H${W}V${H}H0Z`

    if (p.backdrop === 'mesh') {
      const rng = createRng(hashSeed(seed, 151))
      for (let i = 0; i < 5; i++) {
        const [x, y, r] = [rng() * W, rng() * H, U * (0.55 + rng() * 0.5)]
        const color = pal.colors[i % pal.colors.length]
        const a = p.backdropStrength
        s.path(page, { gradient: { kind: 'radial', from: [x, y], to: [x + r, y], stops: [[0, color, a], [0.35, color, a * 0.62], [0.7, color, a * 0.16], [1, color, 0]] } })
      }
    } else if (p.backdrop === 'halo') {
      const [r, a] = [R * 2, p.backdropStrength]
      s.path(page, { gradient: { kind: 'radial', from: [cx, cy], to: [cx + r, cy], stops: [[0, pal.accent, a], [0.45, pal.accent, a * 0.7], [0.75, pal.accent, a * 0.18], [1, pal.accent, 0]] } })
    }

    const [tilt, roll, spin] = [(p.tilt * Math.PI) / 180, (p.roll * Math.PI) / 180, p.spin * TAU]
    const turned = ([x0, y0, z0]: Vec): Vec => {
      const [x, z] = [x0 * Math.cos(spin) + z0 * Math.sin(spin), z0 * Math.cos(spin) - x0 * Math.sin(spin)]
      const [y, depth] = [y0 * Math.cos(tilt) - z * Math.sin(tilt), y0 * Math.sin(tilt) + z * Math.cos(tilt)]
      return [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll), depth]
    }
    const flat = ([x, y, z]: Vec): Pt => {
      const k = R / (1 - z * p.perspective)
      return [cx + x * k, cy - y * k]
    }

    if (p.shape === 'sphere' && p.body > 0) {
      const r = R / Math.sqrt(1 - p.perspective ** 2)
      s.circle(cx, cy, r, {
        gradient: {
          kind: 'radial', from: [cx - r * 0.32, cy - r * 0.36], to: [cx + r * 1.05, cy],
          stops: [[0, mixHex(pal.accent, pal.light, 0.35), p.body * 0.75], [0.5, pal.accent, p.body * 0.45], [1, pal.ground, p.body]],
        },
      })
    }

    // Every line is a circle in space: centre, and two arms a quarter turn apart.
    interface Ring { centre: Vec; a: Vec; b: Vec; color: string }
    const rings: Ring[] = []
    const lineColor = (t: number, across: boolean) =>
      p.coloring === 'mono' ? pal.fg : p.coloring === 'two' ? (across ? pal.accent : (pal.colors[1] ?? pal.fg)) : ramp(pal.colors, Math.round(t * 10) / 10)
    const unit = 1 / (1 + p.tube)
    for (let i = 0; i < p.lat; i++) {
      if (p.shape === 'sphere') {
        const a = ((i + 1) / (p.lat + 1) - 0.5) * Math.PI
        rings.push({ centre: [0, Math.sin(a), 0], a: [Math.cos(a), 0, 0], b: [0, 0, Math.cos(a)], color: lineColor((i + 0.5) / p.lat, true) })
      } else {
        const a = (i / p.lat) * TAU
        const r = (1 + p.tube * Math.cos(a)) * unit
        rings.push({ centre: [0, p.tube * Math.sin(a) * unit, 0], a: [r, 0, 0], b: [0, 0, r], color: lineColor(Math.abs((i / p.lat) * 2 - 1), true) })
      }
    }
    for (let i = 0; i < p.lon; i++) {
      const a = (i / p.lon) * (p.shape === 'sphere' ? Math.PI : TAU)
      const [x, z] = [Math.cos(a), Math.sin(a)]
      const color = lineColor(Math.abs((i / p.lon) * 2 - 1), false)
      if (p.shape === 'sphere') rings.push({ centre: [0, 0, 0], a: [x, 0, z], b: [0, 1, 0], color })
      else rings.push({ centre: [x * unit, 0, z * unit], a: [x * p.tube * unit, 0, z * p.tube * unit], b: [0, p.tube * unit, 0], color })
    }

    const front = new Batch()
    const rear = new Batch()
    for (const ring of rings) {
      const [o, a, b] = [turned(ring.centre), turned(ring.a), turned(ring.b)]
      const arc = (from: number, to: number) => {
        const n = 14
        const at = (q: number) => flat([0, 1, 2].map((k) => o[k] + a[k] * Math.cos(q) + b[k] * Math.sin(q)) as Vec)
        const [points, tangents]: [Pt[], Pt[]] = [[], []]
        const step = (to - from) / n
        for (let i = 0; i <= n; i++) {
          const q = from + step * i
          const [u, v] = [at(q - 0.001), at(q + 0.001)]
          points.push(at(q))
          tangents.push([((v[0] - u[0]) / 0.002) * step, ((v[1] - u[1]) / 0.002) * step])
        }
        return curve(points, tangents)
      }
      // Depth round a circle is a sine wave, so the near side is always one unbroken arc.
      const swing = Math.hypot(a[2], b[2])
      const top = Math.atan2(b[2], a[2])
      const half = swing > 1e-6 ? Math.acos(Math.min(1, Math.max(-1, -o[2] / swing))) : o[2] >= 0 ? Math.PI : 0
      if (half > 0.001) front.add(ring.color, arc(top - half, top + half))
      if (half < Math.PI - 0.001) rear.add(ring.color, arc(top + half, top - half + TAU))
    }
    const width = (p.weight * U) / 1080
    const paint = (opacity: number) => (stroke: string) => ({ stroke, width, opacity, dash: p.dash ? [p.dash, p.dash * 0.8] : undefined })

    const nodes: { at: Pt; z: number; color: string }[] = []
    if (p.node !== 'none' || env.tiling) {
      for (let i = 0; i < p.lat; i++) {
        for (let j = 0; j < p.lon * (p.shape === 'sphere' ? 2 : 1); j++) {
          if (hashSeed(seed, 152, i, j) / 0x7fffffff >= p.nodeShare) continue
          const around = (j / p.lon) * (p.shape === 'sphere' ? Math.PI : TAU)
          const up = p.shape === 'sphere' ? ((i + 1) / (p.lat + 1) - 0.5) * Math.PI : (i / p.lat) * TAU
          const r = p.shape === 'sphere' ? Math.cos(up) : (1 + p.tube * Math.cos(up)) * unit
          const v = turned([r * Math.cos(around), p.shape === 'sphere' ? Math.sin(up) : p.tube * Math.sin(up) * unit, r * Math.sin(around)])
          const pick = hashSeed(seed, 153, i, j) / 0x7fffffff
          nodes.push({ at: flat(v), z: v[2], color: pick < 0.3 ? pal.fg : pal.colors[Math.floor(pick * 97) % pal.colors.length] })
        }
      }
    }
    // Dots shrink towards the back instead of switching off, so they move without popping.
    const size = (z: number) => U * 0.0062 * p.nodeSize * Math.max(0.02, p.backOpacity * 0.6 + (1 - p.backOpacity * 0.6) * Math.min(1, Math.max(0, z * 1.6 + 0.35)))

    if (p.weight > 0 && p.backOpacity > 0) rear.draw(s, paint(p.backOpacity * p.lineOpacity))
    if (p.weight > 0 && p.lineOpacity > 0) front.draw(s, paint(p.lineOpacity))
    if (env.tiling) {
      for (const n of nodes) env.glyph(...n.at, size(n.z) * 7, n.color)
      return
    }
    if (p.node === 'glow') {
      const known = new Set<string>()
      for (const n of nodes) {
        const id = `halo${n.color}`
        if (!known.has(id)) {
          known.add(id)
          s.define(id, () => s.circle(0, 0, 100, {
            gradient: { kind: 'radial', from: [0, 0], to: [100, 0], stops: [[0, n.color, p.glow], [0.3, n.color, p.glow * 0.45], [0.65, n.color, p.glow * 0.1], [1, n.color, 0]] },
          }))
        }
        const k = (size(n.z) * 5) / 100
        s.use(id, [k, 0, 0, k, ...n.at])
      }
    }
    const dots = new Batch()
    for (const n of nodes) dots.add(p.node === 'glow' ? mixHex(n.color, '#ffffff', 0.45) : n.color, dot(...n.at, Math.max(0.05, size(n.z))))
    dots.draw(s)
  },
}
