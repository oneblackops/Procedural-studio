import { mixHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import { ui, type Effect, type RenderEnv } from '../../poster/types'
import { TAU, TONE_SOURCES } from './shared'

interface P {
  region: string; count: number; minSize: number; maxSize: number; gap: number; variety: number; regionSize: number; hollow: number
  density: string; contrast: number; sourceScale: number; invert: boolean
  style: string; stroke: number; rings: number; colors: number; glassTint: number
  breathe: number; phase: number; grown: number
}

const c = ui<P>()
const mapped = (p: P) => p.density !== 'none'

interface Bubble { x: number; y: number; r: number; pick: number; beat: number }

const packed = new Map<string, { asset: unknown; list: Bubble[] }>()

/** Drops circles at random, each as large as its neighbours and its region allow. */
function pack(env: RenderEnv, p: P): Bubble[] {
  const { W, H, U, seed, textRect, text, brand } = env
  const room = textRect && text.style === 'free' ? textRect : null
  const key = JSON.stringify([
    W, H, seed, p.region, p.count, p.minSize, p.maxSize, p.gap, p.variety, p.regionSize, p.hollow, p.density, p.contrast, p.sourceScale, p.invert,
    room, env.repelling, brand.scale, brand.rotate, brand.x, brand.y, brand.clearance,
  ])
  // Packing is the slow part, and most changes and every animation frame leave it alone.
  const known = packed.get(key)
  if (known && known.asset === env.asset) return known.list
  const rng = createRng(hashSeed(seed, 141))
  const tone = mapped(p) ? env.tone({ source: p.density, contrast: p.contrast, invert: p.invert, scale: p.sourceScale }) : null
  const [least, most] = [Math.min(p.minSize, p.maxSize) * U, Math.max(p.minSize, p.maxSize) * U]
  const gap = p.gap * U
  const list: Bubble[] = []
  const inside = p.region === 'brand' ? env.brandDistance : null
  for (let tries = 0; tries < p.count * 60 && list.length < p.count; tries++) {
    const [x, y, size, pick, beat] = [rng() * W, rng() * H, rng(), rng(), rng()]
    let r = least + (most - least) * (1 - p.variety * size ** 0.6)
    if (tone) {
      const v = tone(x, y)
      if (v < 0.06) continue
      r = least + (r - least) * v
    }
    if (p.region === 'circle') r = Math.min(r, (U / 2) * p.regionSize - Math.hypot(x - W / 2, y - H / 2))
    else if (inside) r = Math.min(r, -inside(x, y))
    if (p.hollow > 0) r = Math.min(r, Math.hypot(x - W / 2, y - H / 2) - (U / 2) * p.hollow)
    if (r < least) continue
    if (room) {
      const [dx, dy] = [Math.max(room.x - x, 0, x - room.x - room.w), Math.max(room.y - y, 0, y - room.y - room.h)]
      r = Math.min(r, Math.hypot(dx, dy) - U * 0.02)
    }
    if (env.repelling && env.brandDistance) r = Math.min(r, env.brandDistance(x, y) - brand.clearance * U * 0.5)
    for (const o of list) {
      if (r < least) break
      r = Math.min(r, Math.hypot(o.x - x, o.y - y) - o.r - gap)
    }
    if (r >= least) list.push({ x, y, r, pick, beat })
  }
  // Enough for the canvas and its row of seed previews.
  if (packed.size > 16) packed.delete(packed.keys().next().value!)
  packed.set(key, { asset: env.asset, list })
  return list
}

export const bubbles: Effect<P> = {
  label: 'Bubble pack',
  vector: true,
  defaults: {
    region: 'page', count: 260, minSize: 0.007, maxSize: 0.17, gap: 0.004, variety: 0.7, regionSize: 0.9, hollow: 0,
    density: 'none', contrast: 1.4, sourceScale: 1, invert: false,
    style: 'mixed', stroke: 0.003, rings: 0, colors: 4, glassTint: 0.65,
    breathe: 0.25, phase: 0, grown: 1,
  },
  layout: { style: 'none', align: 'left', position: 'bottom', size: 0.8 },
  tiles: true,
  repels: true,
  showsBrand: (p) => p.region === 'brand' || p.density === 'brand',
  controls: [
    c.choice('region', 'Pack into', { page: 'Page', circle: 'Circle', brand: 'Brand shape' }),
    c.slider('regionSize', 'Circle size', 0.2, 1.6, 0.05, (p) => p.region === 'circle'),
    c.slider('count', 'Most bubbles', 5, 900, 5),
    c.slider('minSize', 'Smallest', 0.003, 0.08, 0.001),
    c.slider('maxSize', 'Largest', 0.01, 0.45, 0.005),
    c.slider('variety', 'Size variety', 0, 1, 0.05),
    c.slider('gap', 'Gap', 0, 0.04, 0.001),
    c.slider('hollow', 'Centre void radius', 0, 0.6, 0.01),
    c.heading('Size map'),
    c.choice('density', 'Sized by', { none: 'Chance', ...TONE_SOURCES }, 3),
    c.slider('contrast', 'Contrast', 0.3, 5, 0.1, mapped),
    c.slider('sourceScale', 'Map size', 0.3, 3, 0.05, mapped),
    c.toggle('invert', 'Invert', mapped),
    c.heading('Look'),
    c.choice('style', 'Style', { fill: 'Filled', stroke: 'Outline', glass: 'Glass', mixed: 'Mixed' }),
    c.slider('colors', 'Colours', 1, 8),
    c.slider('stroke', 'Outline weight', 0.0005, 0.015, 0.0005, (p) => p.style !== 'glass' && p.style !== 'fill'),
    c.slider('rings', 'Inner rings', 0, 6, 1, (p) => p.style !== 'glass'),
    c.slider('glassTint', 'Glass tint', 0.05, 1, 0.05, (p) => p.style === 'glass' || p.style === 'mixed'),
    c.heading('Movement'),
    c.slider('breathe', 'Breathing', 0, 1, 0.05),
    c.cycle('phase', 'Breath', (p) => p.breathe > 0),
    c.slider('grown', 'Grown so far', 0, 1, 0.01),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, U, pal } = env
    const list = pack(env, p)
    const hues = [...pal.colors, pal.fg].slice(0, p.colors)
    // One bubble per colour, 100 units across the radius, stamped at every size.
    const glass = (color: string) => {
      const id = `glass${color}`
      s.define(id, () => {
        s.circle(0, 0, 100, {
          gradient: {
            kind: 'radial', from: [-28, -34], to: [100, 0],
            stops: [[0, mixHex(color, '#ffffff', 0.75), p.glassTint * 0.55], [0.5, color, p.glassTint * 0.6], [0.85, color, p.glassTint * 0.85], [1, mixHex(color, '#ffffff', 0.35), Math.min(1, p.glassTint * 1.3)]],
          },
        })
        s.circle(0, 0, 98.5, { stroke: mixHex(color, '#ffffff', 0.55), width: 2.2, opacity: 0.8 })
        s.path('M-72 -30C-62 -56 -40 -72 -14 -76C-36 -62 -54 -48 -72 -30Z', { fill: '#ffffff', opacity: 0.75 })
        s.circle(40, 52, 6, { fill: '#ffffff', opacity: 0.4 })
      })
      return id
    }
    const ids = new Map<string, string>()
    list.forEach((b, i) => {
      const born = Math.min(1, Math.max(0, p.grown * (list.length * 0.25 + 1) * 1.25 - i * 0.25 * (p.grown < 1 ? 1 : 0)))
      // Bubbles only ever shrink from their packed size, so they can never touch.
      const r = b.r * (p.grown >= 1 ? 1 : born) * (1 - p.breathe * 0.45 * (0.5 - 0.5 * Math.cos((p.phase + b.beat) * TAU)))
      const color = hues[Math.floor(b.pick * hues.length)]
      if (env.tiling) return env.glyph(b.x, b.y, Math.max(0.1, r * 1.9), color)
      const kind = p.style === 'mixed' ? (['fill', 'stroke', 'fill', 'glass'] as const)[Math.floor(b.beat * 4)] : p.style
      if (kind === 'glass') {
        let id = ids.get(color)
        if (!id) ids.set(color, (id = glass(color)))
        const k = Math.max(0.0005, r / 100)
        return s.use(id, [k, 0, 0, k, b.x, b.y])
      }
      const line = p.stroke * U
      const size = Math.max(0.05, r)
      if (kind === 'stroke') s.circle(b.x, b.y, Math.max(0.05, size - line / 2), { stroke: color, width: line })
      else s.circle(b.x, b.y, size, { fill: color })
      const inner = kind === 'stroke' ? color : pal.ground
      for (let q = 1; q <= p.rings; q++) {
        const ring = size * (1 - q / (p.rings + 1))
        s.circle(b.x, b.y, Math.max(0.05, ring), { stroke: inner, width: Math.min(line, size * 0.12) })
      }
    })
  },
}
