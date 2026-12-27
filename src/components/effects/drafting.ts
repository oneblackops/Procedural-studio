import { contrast, mixHex } from '../../lib/color'
import { createRng, hashSeed, shuffled } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { ui, type Control, type Pal, type RenderEnv } from '../../poster/types'
import { Batch, box, curve, flowAround, polyline, TAU } from './shared'

/** The line-drawing grid types of the Modular grid engine. */
export const DRAFTS = {
  ribbon: 'Twisted ribbon', stack: 'Wave-stack', lattice: 'Dual-focal lattice', curves: 'Asymptotic curves', funnel: 'Orbital funnel', radar: 'Radar arcs',
}
type DraftId = keyof typeof DRAFTS

/** Each type keeps its own settings, so switching between them loses nothing. */
export interface DraftParams {
  centerX: number; centerY: number; inkId: string; spotId: string; strength: number; clearText: boolean
  ribbonFrames: number; ribbonAmp: number; ribbonFreq: number; ribbonTwist: number; ribbonWide: number; ribbonTall: number; ribbonTaper: number
  ribbonLean: number; ribbonWeight: number; ribbonNodes: boolean; ribbonNodeAt: number; ribbonNodeSize: number
  stackCount: number; stackAmp: number; stackFreq: number; stackHeight: number; stackVary: number; stackTilt: number; stackSpots: number; stackWeight: number
  focalGap: number; focalFrames: number; focalReach: number; focalRays: number; focalSkew: number; focalTicks: boolean; focalWeight: number
  curveCount: number; curveTight: number; curveSpread: number; curveJitter: number; curveSpots: number; curveFlow: string; curveWeight: number
  funnelRings: number; funnelSize: number; funnelFlat: number; funnelDepth: number; funnelTilt: number; funnelGap: number; funnelWeight: number
  radarRings: number; radarStep: number; radarVoid: number; radarWeight: number; radarArcs: number; radarThick: number; radarMin: number; radarMax: number; radarCrop: string
}
interface P extends DraftParams { geometry: string; phase: number; dash: number }

export const isDraft = (p: { geometry: string }) => p.geometry in DRAFTS
const is = (id: DraftId) => (p: { geometry: string }) => p.geometry === id

export const draftDefaults: DraftParams = {
  centerX: 0.5, centerY: 0.5, inkId: 'auto', spotId: 'auto', strength: 0.9, clearText: true,
  ribbonFrames: 72, ribbonAmp: 0.3, ribbonFreq: 0.75, ribbonTwist: 250, ribbonWide: 0.95, ribbonTall: 0.26, ribbonTaper: -0.4,
  ribbonLean: 24, ribbonWeight: 2.2, ribbonNodes: true, ribbonNodeAt: 0.2, ribbonNodeSize: 1,
  stackCount: 110, stackAmp: 0.085, stackFreq: 1.25, stackHeight: 0.24, stackVary: 0.75, stackTilt: 0.35, stackSpots: 8, stackWeight: 2.4,
  focalGap: 0.44, focalFrames: 7, focalReach: 0.27, focalRays: 16, focalSkew: 1, focalTicks: true, focalWeight: 3.6,
  curveCount: 14, curveTight: 9, curveSpread: 0.03, curveJitter: 0.5, curveSpots: 20, curveFlow: 'up', curveWeight: 2.4,
  funnelRings: 30, funnelSize: 0.52, funnelFlat: 0.8, funnelDepth: 0.32, funnelTilt: 0, funnelGap: 120, funnelWeight: 2.2,
  radarRings: 16, radarStep: 0.045, radarVoid: 0.18, radarWeight: 2, radarArcs: 4, radarThick: 26, radarMin: 35, radarMax: 100, radarCrop: 'bleed',
}

export function draftControls(): Control[] {
  const c = ui<P>()
  const weight = (key: `${string}Weight` & keyof P, id: DraftId) => c.slider(key as 'dash', 'Stroke weight', 0.3, 14, 0.1, is(id))
  return [
    c.slider('ribbonFrames', 'Frame count', 6, 160, 1, is('ribbon')),
    c.slider('ribbonAmp', 'Spine wave amplitude', 0, 0.8, 0.01, is('ribbon')),
    c.slider('ribbonFreq', 'Spine wave frequency', 0.2, 3, 0.05, is('ribbon')),
    c.slider('ribbonLean', 'Spine angle', -90, 90, 1, is('ribbon'), '°'),
    c.slider('ribbonTwist', 'Twist range', 0, 720, 5, is('ribbon'), '°'),
    c.slider('ribbonWide', 'Frame width', 0.05, 1.5, 0.01, is('ribbon')),
    c.slider('ribbonTall', 'Frame height', 0.05, 1, 0.01, is('ribbon')),
    c.slider('ribbonTaper', 'Growth along spine', -1, 1, 0.01, is('ribbon')),
    weight('ribbonWeight', 'ribbon'),
    c.toggle('ribbonNodes', 'Accent nodes', is('ribbon')),
    c.slider('ribbonNodeAt', 'Node position', 0, 1, 0.01, (p) => is('ribbon')(p) && p.ribbonNodes),
    c.slider('ribbonNodeSize', 'Node size', 0.3, 4, 0.1, (p) => is('ribbon')(p) && p.ribbonNodes),

    c.slider('stackCount', 'Column density', 12, 220, 1, is('stack')),
    c.slider('stackAmp', 'Ridge amplitude', 0, 0.4, 0.005, is('stack')),
    c.slider('stackFreq', 'Ridge frequency', 0.3, 4, 0.05, is('stack')),
    c.slider('stackHeight', 'Column height', 0.03, 0.8, 0.01, is('stack')),
    c.slider('stackVary', 'Height variance', 0, 1, 0.01, is('stack')),
    c.slider('stackTilt', 'Perspective tilt', -1, 1, 0.01, is('stack')),
    c.slider('stackSpots', 'Accent highlight', 0, 100, 1, is('stack'), '%'),
    weight('stackWeight', 'stack'),

    c.slider('focalGap', 'Focal separation', 0, 1.2, 0.01, is('lattice')),
    c.slider('focalFrames', 'Nested frames', 1, 24, 1, is('lattice')),
    c.slider('focalReach', 'Frame reach', 0.08, 0.9, 0.01, is('lattice')),
    c.slider('focalSkew', 'Frame skew / inset', 0, 1.5, 0.01, is('lattice')),
    c.slider('focalRays', 'Rays per focus', 0, 48, 1, is('lattice')),
    c.toggle('focalTicks', 'Corner ticks', is('lattice')),
    weight('focalWeight', 'lattice'),

    c.choice('curveFlow', 'Orientation', { up: 'Bottom-up', down: 'Top-down', mirror: 'Mirrored' }, 3, is('curves')),
    c.slider('curveCount', 'Curve count', 1, 80, 1, is('curves')),
    c.slider('curveTight', 'Tightness', 1, 16, 0.1, is('curves')),
    c.slider('curveSpread', 'Baseline spread', 0, 0.4, 0.005, is('curves')),
    c.slider('curveJitter', 'Spacing jitter', 0, 1, 0.01, is('curves')),
    c.slider('curveSpots', 'Accent highlight', 0, 100, 1, is('curves'), '%'),
    weight('curveWeight', 'curves'),

    c.slider('funnelRings', 'Ring count', 2, 90, 1, is('funnel')),
    c.slider('funnelSize', 'Funnel size', 0.1, 1.2, 0.01, is('funnel')),
    c.slider('funnelFlat', 'Eccentricity', 0, 0.98, 0.01, is('funnel')),
    c.slider('funnelDepth', 'Vertical depth offset', -1, 1, 0.01, is('funnel')),
    c.slider('funnelTilt', 'Rotation tilt', -180, 180, 1, is('funnel'), '°'),
    c.slider('funnelGap', 'Arc gap', 0, 300, 1, is('funnel'), '°'),
    weight('funnelWeight', 'funnel'),

    c.slider('radarRings', 'Ring count', 1, 48, 1, is('radar')),
    c.slider('radarStep', 'Ring spacing', 0.01, 0.15, 0.001, is('radar')),
    c.slider('radarVoid', 'Centre void radius', 0, 0.6, 0.01, is('radar')),
    weight('radarWeight', 'radar'),
    c.slider('radarArcs', 'Highlight arcs', 0, 16, 1, is('radar')),
    c.slider('radarThick', 'Highlight thickness', 2, 90, 1, is('radar')),
    c.slider('radarMin', 'Shortest arc', 4, 340, 1, is('radar'), '°'),
    c.slider('radarMax', 'Longest arc', 4, 340, 1, is('radar'), '°'),
    c.choice('radarCrop', 'Crop', { bleed: 'Full bleed', margin: 'Margin', round: 'Round' }, 3, is('radar')),

    c.cycle('phase', 'Wave drift and twist', is('ribbon')),
    c.cycle('phase', 'Ridge phase', is('stack')),
    c.cycle('phase', 'Ray rotation', is('lattice')),
    c.cycle('phase', 'Curve sweep', is('curves')),
    c.cycle('phase', 'Orbital breathing', is('funnel')),
    c.cycle('phase', 'Arc rotation', is('radar')),
    c.slider('centerX', 'Position X', 0, 1, 0.01, isDraft),
    c.slider('centerY', 'Position Y', 0, 1, 0.01, isDraft),
    c.heading('Lines', isDraft),
    c.swatch('inkId', 'Line colour', isDraft),
    c.swatch('spotId', 'Highlight colour', (p) => isDraft(p) && !is('funnel')(p) && !is('lattice')(p)),
    c.slider('strength', 'Line strength', 0.05, 1, 0.05, isDraft),
    c.slider('dash', 'Dash length', 0, 60, 1, isDraft),
    c.toggle('clearText', 'Keep lines off plain text', isDraft),
  ]
}

/** A line, or a smooth curve when it carries a direction at each point. */
interface Line { at: Pt[]; lean?: Pt[]; closed?: boolean }
interface Spot { line: Line; width: number; color: number }
interface Drawing {
  lines: Line[]
  weight: number
  /** Drawn thinner, beneath the lines. */
  hairs: Line[]
  /** Drawn over the lines in highlight colours. */
  spots: Spot[]
  squares: { at: Pt; r: number }[]
  /** Where the brand sits when it is the tile. */
  marks: Pt[]
  clip?: string
}

/** Part of an ellipse, as few curves as stay accurate. `parts` is fixed by the span, so turning keeps the points matched. */
function arc([cx, cy]: Pt, rx: number, ry: number, turn: number, from: number, span: number): Line {
  const parts = Math.max(2, Math.ceil(span / (TAU / 12)))
  const step = span / parts
  const pull = 4 * Math.tan(step / 4)
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  const at: Pt[] = []
  const lean: Pt[] = []
  for (let i = 0; i <= parts; i++) {
    const a = from + step * i
    const [x, y, dx, dy] = [Math.cos(a) * rx, Math.sin(a) * ry, -Math.sin(a) * rx * pull, Math.cos(a) * ry * pull]
    at.push([cx + x * c - y * s, cy + x * s + y * c])
    lean.push([dx * c - dy * s, dx * s + dy * c])
  }
  return { at, lean }
}

/** Enough points along a line to bend it. */
function finely({ at, lean, closed }: Line, step: number): Pt[] {
  const ring = closed ? [...at, at[0]] : at
  const out: Pt[] = [ring[0]]
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]]
    const n = Math.min(200, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)))
    for (let k = 1; k <= n; k++) {
      const t = k / n
      if (!lean) {
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
        continue
      }
      const [h, g] = [t * t * (3 - 2 * t), t * (1 - t)]
      const axis = (q: 0 | 1) => a[q] + (b[q] - a[q]) * h + g * ((1 - t) * lean[i - 1][q] - t * lean[i][q])
      out.push([axis(0), axis(1)])
    }
  }
  return out
}

const segment = ([a, b]: [Pt, Pt], from: number, to: number): Line => {
  const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  return { at: [at(from), at(to)] }
}

const blank = (weight: number): Drawing => ({ lines: [], weight, hairs: [], spots: [], squares: [], marks: [] })

/** Rectangles strung along a wave, each turned a little further about its upright axis. */
function ribbon({ H, U, seed }: RenderEnv, p: P, [cx, cy]: Pt): Drawing {
  const out = blank(p.ribbonWeight)
  const n = p.ribbonFrames
  const long = Math.max(H, U * 1.2) * 1.15
  const lean = (p.ribbonLean * Math.PI) / 180
  const turnBy = (p.ribbonTwist * Math.PI) / 180
  const drift = Math.sin(p.phase * TAU)
  const frame = (i: number): Pt[] => {
    const u = n > 1 ? i / (n - 1) - 0.5 : 0
    const wave = (u * p.ribbonFreq + p.phase) * TAU
    const [sx, sy] = [Math.sin(wave) * p.ribbonAmp * U, u * long]
    const [x, y] = [cx + sx * Math.cos(lean) - sy * Math.sin(lean), cy + sx * Math.sin(lean) + sy * Math.cos(lean)]
    const angle = u * turnBy + drift * Math.min(0.5, turnBy * 0.12)
    const size = 1 + p.ribbonTaper * u * 1.6
    const [w, h] = [(p.ribbonWide * U * size) / 2, (p.ribbonTall * U * size) / 2]
    // Uprights stay upright; the nearer one is taller, which slopes the long edges.
    const side = (q: number): [number, number] => {
      const near = 1 / (1 - 0.55 * q * Math.sin(angle))
      return [x + q * Math.cos(angle) * w * near, h * near]
    }
    const [[x0, h0], [x1, h1]] = [side(-1), side(1)]
    return [[x0, y - h0], [x1, y - h1], [x1, y + h1], [x0, y + h0]]
  }
  for (let i = 0; i < n; i++) {
    const at = frame(i)
    out.lines.push({ at, closed: true })
    if (i % Math.ceil(n / 24) === 0) out.marks.push(at[1])
  }
  if (p.ribbonNodes) {
    // One upright picked out as a column of squares, with a few left out.
    const index = Math.round(p.ribbonNodeAt * (n - 1))
    const at = frame(index)
    // The nearer upright, which is the longer one. Chosen at rest, so it never swaps sides.
    const [top, foot] = Math.sin((n > 1 ? index / (n - 1) - 0.5 : 0) * turnBy) < 0 ? [at[0], at[3]] : [at[1], at[2]]
    const rng = createRng(hashSeed(seed, 71))
    const r = U * 0.0065 * p.ribbonNodeSize
    // Counted from the settings, not the frame, so the column keeps its squares while it moves.
    const slots = Math.max(2, Math.min(60, Math.round((p.ribbonTall * U * 1.2) / (r * 3.6))))
    for (let k = 0; k < slots; k++) {
      if (rng() < 0.28 && k && k < slots - 1) continue
      out.squares.push({ at: segment([top, foot], k / (slots - 1), 1).at[0], r })
    }
  }
  return out
}

/** Tall narrow frames standing across a wave, their heights changing in steps. */
function stack({ W, U, seed }: RenderEnv, p: P, [cx, cy]: Pt): Drawing {
  const out = blank(p.stackWeight)
  const rng = createRng(hashSeed(seed, 72))
  const n = p.stackCount
  const span = W * 1.3
  // Neighbours share a level for a few columns, then jump.
  let [left, up, down] = [0, 0, 0]
  for (let i = 0; i < n; i++) {
    if (left-- <= 0) {
      left = Math.floor(rng() * 4)
      ;[up, down] = [rng(), rng()]
    }
    const reach = (level: number) => {
      const stepped = Math.round((level * 0.75 + rng() * 0.25) * 7) / 7
      return U * p.stackHeight * (1 + p.stackVary * (stepped * 2.1 - 1))
    }
    const heights = [reach(up), reach(down)]
    const wide = U * (0.028 + rng() * 0.028)
    const rolls = Array.from({ length: 4 }, () => [rng(), rng(), rng()])

    const x = cx + ((i + 0.5) / n - 0.5) * span
    const wave = ((x - cx) / W) * p.stackFreq * TAU + p.phase * TAU
    const y = cy + Math.sin(wave) * p.stackAmp * U
    const slope = (Math.cos(wave) * p.stackAmp * U * p.stackFreq * TAU) / W
    const size = Math.hypot(slope, 1)
    const [nx, ny] = [slope / size, -1 / size]
    // Caps lie level. They widen towards the end that leans nearer.
    const cap = (q: 1 | -1, h: number): [Pt, Pt] => {
      const near = 1 + q * p.stackTilt * 0.6 + (h / U) * 0.9
      const [ex, ey] = [x + nx * h * q, y + ny * h * q]
      return [[ex - (wide * near) / 2, ey], [ex + (wide * near) / 2, ey]]
    }
    const [[a, b], [d, e]] = [cap(1, heights[0]), cap(-1, heights[1])]
    out.lines.push({ at: [a, b, e, d], closed: true })
    if (i % Math.ceil(n / 24) === 0) out.marks.push([(a[0] + b[0]) / 2, a[1]])
    const edges: [Pt, Pt][] = [[a, b], [b, e], [e, d], [d, a]]
    edges.forEach((edge, k) => {
      const [chance, from, share] = rolls[k]
      if (chance * 100 >= p.stackSpots) return
      // Long edges light up in part, caps in full.
      const length = k % 2 ? 0.2 + share * 0.4 : 1
      out.spots.push({ line: segment(edge, from * (1 - length), from * (1 - length) + length), width: p.stackWeight * 1.6, color: 0 })
    })
  }
  return out
}

/** Frames hinged on two points, mirrored left to right and top to bottom. */
function dualFocal({ U }: RenderEnv, p: P, [cx, cy]: Pt): Drawing {
  const out = blank(p.focalWeight)
  const half = (p.focalGap * U) / 2
  const n = p.focalFrames
  const breathe = Math.sin(p.phase * TAU) * 0.3
  for (let i = 0; i < n; i++) {
    const angle = ((i + 0.5 + breathe) / n) * Math.PI
    const inward = Math.cos(angle)
    // Frames leaning in shrink, as if swung away from the viewer.
    const reach = p.focalReach * U * Math.max(0.08, 1 - p.focalSkew * inward * (0.7 + 0.26 * inward - 0.4 * inward * inward))
    const [dx, dy] = [inward * reach - half, Math.sin(angle) * reach]
    const corner = (sx: number, sy: number): Pt => [cx + sx * dx, cy - sy * dy]
    const corners = [corner(1, 1), corner(-1, 1), corner(-1, -1), corner(1, -1)]
    out.lines.push({ at: [corners[0], corners[1]] }, { at: [corners[3], corners[2]] })
    for (const s of [-1, 1]) {
      const focus: Pt = [cx + s * half, cy]
      out.lines.push({ at: [corner(-s, 1), focus, corner(-s, -1)] })
    }
    out.marks.push(...corners)
    if (!p.focalTicks) continue
    const t = U * 0.013
    corners.forEach((at, k) => {
      const [sx, sy] = [k === 0 || k === 3 ? 1 : -1, k < 2 ? 1 : -1]
      const across = -Math.sign(dx || -1) * sx * t
      // The second side runs down the leg, towards the focus.
      const [lx, ly] = [-sx * inward * t, sy * Math.sin(angle) * t]
      out.lines.push({ at: [[at[0] + across, at[1]], [at[0] + across + lx, at[1] + ly], [at[0] + lx, at[1] + ly]] })
    })
  }
  const rays = p.focalRays
  // Whole ray gaps per cycle, so the fan lands on itself.
  const turn = (p.phase * Math.max(1, Math.round(rays / 8)) * TAU) / Math.max(1, rays)
  for (const s of [-1, 1]) {
    const focus: Pt = [cx + s * half, cy]
    for (let i = 0; i < rays; i++) {
      const a = ((i + 0.5) / rays) * TAU + turn
      out.hairs.push({ at: [focus, [focus[0] + s * Math.cos(a) * p.focalReach * U * 1.7, cy + Math.sin(a) * p.focalReach * U * 1.7]] })
    }
  }
  return out
}

/** Curves that leave one baseline and rise ever closer to their own upright. */
function asymptotes({ W, H, U, seed }: RenderEnv, p: P, [cx, cy]: Pt): Drawing {
  const out = blank(p.curveWeight)
  const rng = createRng(hashSeed(seed, 73))
  const n = p.curveCount
  const mirror = p.curveFlow === 'mirror'
  const sign = p.curveFlow === 'down' ? 1 : -1
  const [dx, dy] = [cx - W / 2, cy - H / 2]
  const base = (sign < 0 ? H * 0.96 : H * 0.04) + dy
  const room = (mirror ? W / 2 : W) * 0.94
  const steps = 26
  const share = room / n
  for (let i = 0; i < n; i++) {
    const [r1, r2, r3] = [rng() - 0.5, rng() - 0.5, rng()]
    const sway = Math.sin((p.phase + i / n) * TAU) * Math.max(share * 0.6, U * 0.02)
    // Without jitter the uprights are evenly spaced.
    const reach = Math.max(U * 0.01, room * ((i + 0.6) / n) + r1 * share * 1.6 * p.curveJitter + sway)
    const rate = (p.curveTight / U) * (1 + r2 * 0.9 * p.curveJitter)
    const start = base + sign * (n > 1 ? i / (n - 1) : 0) * p.curveSpread * U
    const top = H + Math.abs(dy) + U * 0.1
    const point = (k: number, side: number) => {
      // Steps start short, where the curve bends, and lengthen where it runs straight.
      const y = top * k * k
      const left = Math.exp(-rate * y)
      const vy = 2 * top * k
      const at: Pt = [(side > 0 ? dx : W + dx) + side * reach * (1 - left), start + sign * y]
      return { at, lean: [(side * reach * rate * left * vy) / steps, (sign * vy) / steps] as Pt }
    }
    for (const side of mirror ? [1, -1] : [1]) {
      const points = Array.from({ length: steps + 1 }, (_, k) => point(k / steps, side))
      const line = { at: points.map((q) => q.at), lean: points.map((q) => q.lean) }
      if (r3 * 100 < p.curveSpots) out.spots.push({ line, width: p.curveWeight, color: 0 })
      else out.lines.push(line)
      out.marks.push([points[steps].at[0], H / 2 + sign * H * (r3 - 0.5) * 0.7])
    }
  }
  return out
}

/** Ellipses whose centres sink as they widen. */
function funnel({ U }: RenderEnv, p: P, [cx, cy]: Pt): Drawing {
  const out = blank(p.funnelWeight)
  const n = p.funnelRings
  const turn = (p.funnelTilt * Math.PI) / 180
  const flat = Math.sqrt(1 - p.funnelFlat ** 2)
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n
    // A swell that travels outwards.
    const swell = 1 + 0.09 * (Math.sin((p.phase - t * 1.5) * TAU) + Math.sin(t * 1.5 * TAU))
    const r = p.funnelSize * U * t ** 2.1 * swell
    // Down, up to pinch the lower edges together, then down again: a well seen from above.
    const pinch = Math.min(1, Math.max(0, (t - 0.3) / 0.35))
    const sink = p.funnelDepth * U * (t ** 2.1 - 0.5 * pinch * pinch * (3 - 2 * pinch))
    const at: Pt = [cx - Math.sin(turn) * sink, cy + Math.cos(turn) * sink]
    // The mouth opens gradually, so only the outer rings are cut.
    const open = Math.max(0, (t - 0.55) / 0.45)
    const gap = ((p.funnelGap * Math.PI) / 180) * open * open
    const line = arc(at, r, r * flat, turn, Math.PI / 2 + gap / 2, TAU - gap)
    out.lines.push(line)
    if (i % Math.ceil(n / 12) === 0) out.marks.push(line.at[2], line.at[line.at.length - 3])
  }
  return out
}

/** Left, top, right and bottom of the space kept for loose words, which have no card behind them. */
function textGap({ U, text, textRect: r }: RenderEnv, p: P) {
  if (!p.clearText || !r || text.style !== 'free') return null
  const m = U * 0.035
  return [r.x - m, r.y - m, r.x + r.w + m, r.y + r.h + m].map(Math.round)
}

/** Even rings around a clear centre, with thick arcs lying exactly on some of them. */
function radar(env: RenderEnv, p: P, at: Pt): Drawing {
  const { W, H, U, seed } = env
  const out = blank(p.radarWeight)
  const edge = Math.min(W, H) * 0.47
  const radius = (i: number) => (p.radarVoid + i * p.radarStep) * U
  const rings = Array.from({ length: p.radarRings }, (_, i) => i).filter((i) => radius(i) > 1 && (p.radarCrop !== 'round' || radius(i) <= edge))
  for (const i of rings) {
    out.lines.push({ ...arc(at, radius(i), radius(i), 0, 0, TAU) })
    const a = i * 2.4
    out.marks.push([at[0] + Math.cos(a) * radius(i), at[1] + Math.sin(a) * radius(i)])
  }
  if (p.radarCrop === 'margin') {
    const m = U * 0.05
    out.clip = `M${m} ${m}H${W - m}V${H - m}H${m}Z`
  }
  const rng = createRng(hashSeed(seed, 74))
  const words = textGap(env, p)
  const inside = (x: number, y: number) =>
    x > 0 && y > 0 && x < W && y < H && !(words && x > words[0] && y > words[1] && x < words[2] && y < words[3])
  // Rings are dealt without repeats; those mostly off the page come last.
  const far = Math.hypot(W, H) * 0.42
  const deck = shuffled(rings, rng).sort((a, b) => Number(radius(a) > far) - Number(radius(b) > far))
  const [low, high] = [Math.min(p.radarMin, p.radarMax), Math.max(p.radarMin, p.radarMax)]
  for (let k = 0; k < Math.min(p.radarArcs, deck.length); k++) {
    const r = radius(deck[k])
    const own = createRng(hashSeed(seed, 75, k))
    const span = ((low + own() * (high - low)) * Math.PI) / 180
    const way = own() < 0.5 ? -1 : 1
    let from = own() * TAU
    for (let tries = 0; tries < 16 && !inside(at[0] + Math.cos(from + span / 2) * r, at[1] + Math.sin(from + span / 2) * r); tries++) from = own() * TAU
    out.spots.push({ line: arc(at, r, r, 0, from + way * p.phase * TAU, span), width: p.radarThick, color: k })
  }
  return out
}

const MAKERS: Record<DraftId, (env: RenderEnv, p: P, center: Pt) => Drawing> = {
  ribbon, stack, lattice: dualFocal, curves: asymptotes, funnel, radar,
}

function inks(pal: Pal, palette: RenderEnv['palette'], p: P) {
  const pick = (id: string) => palette.find((c) => c.id === id)?.color
  const ink = pick(p.inkId) ?? (is('radar')(p) || is('curves')(p) ? pal.fg : pal.accent)
  const own = pick(p.spotId)
  const others = pal.colors.filter((c) => c !== ink)
  // Among coloured lines, highlights take whichever colour stands out most. Neutral lines pair with the accent.
  if (ink !== pal.fg) others.sort((a, b) => contrast(b, pal.ground) - contrast(a, pal.ground))
  return { ink, spots: own ? [own] : others.length ? others : [pal.fg === ink ? mixHex(pal.fg, pal.ground, 0.4) : pal.fg] }
}

export function renderDraft(env: RenderEnv, p: P) {
  const { s, W, H, U, pal, palette } = env
  const drawing = MAKERS[p.geometry as DraftId](env, p, [W * p.centerX, H * p.centerY])
  const { ink, spots } = inks(pal, palette, p)
  const unit = U / 1080
  const trace = (line: Line) => {
    if (env.repelling) return flowAround(env, finely(line, U * 0.008)).map((x) => polyline(x)).join('')
    return line.lean ? curve(line.at, line.lean) : polyline(line.at, line.closed)
  }

  const draw = () => {
    // Rings read as a quiet scale behind their arcs.
    const opacity = p.strength * (is('radar')(p) ? 0.55 : 1)
    const dash = p.dash ? [p.dash, p.dash * 0.8] : undefined
    if (drawing.hairs.length) s.path(drawing.hairs.map(trace).join(''), { stroke: ink, width: drawing.weight * unit * 0.4, opacity: opacity * 0.7, dash })
    s.path(drawing.lines.map(trace).join(''), { stroke: ink, width: drawing.weight * unit, opacity, dash })
    for (const spot of drawing.spots) {
      const d = trace(spot.line)
      if (d) s.path(d, { stroke: spots[spot.color % spots.length], width: spot.width * unit })
    }
    if (env.tiling) {
      for (const at of drawing.marks) env.glyph(...env.push(...at), U * 0.05, spots[0])
      return
    }
    const squares = new Batch()
    for (const { at, r } of drawing.squares) if (!env.blocked(...at)) squares.add(spots[0], box(...env.push(...at), r))
    squares.draw(s)
  }

  let clip = drawing.clip
  const gap = textGap(env, p)
  if (gap) {
    const [x0, y0, x1, y1] = gap
    // Wound the other way round, so it is cut out.
    clip = `${clip ?? `M0 0H${W}V${H}H0Z`}M${x0} ${y0}V${y1}H${x1}V${y0}Z`
  }
  if (clip) s.group({ clip }, draw)
  else draw()
}
