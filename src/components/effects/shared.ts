import { mixHex } from '../../lib/color'
import { shuffled } from '../../lib/random'
import type { Pt } from '../../lib/types'
import type { Paint, Surface } from '../../poster/surface'
import type { RenderEnv } from '../../poster/types'

export const TAU = Math.PI * 2
const f = (n: number) => n.toFixed(1)

/** Position on a circle that starts and ends at 0,0: offsets noise so it loops. */
export const loop = (phase: number, reach: number): Pt => [(Math.cos(phase * TAU) - 1) * reach, Math.sin(phase * TAU) * reach]

export const mod = (n: number, m: number) => ((n % m) + m) % m

export const polyline = (points: Pt[], closed = false) =>
  points.length < 2 ? '' : `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}${closed ? 'Z' : ''}`

/** A smooth curve through points, given the direction and pace at each one. */
export function curve(points: Pt[], tangents: Pt[], join = false) {
  let d = `${join ? 'L' : 'M'}${f(points[0][0])} ${f(points[0][1])}`
  for (let i = 1; i < points.length; i++) {
    const [a, b, s, t] = [points[i - 1], points[i], tangents[i - 1], tangents[i]]
    d += `C${f(a[0] + s[0] / 3)} ${f(a[1] + s[1] / 3)} ${f(b[0] - t[0] / 3)} ${f(b[1] - t[1] / 3)} ${f(b[0])} ${f(b[1])}`
  }
  return d
}

/** Steps through a palette without hard edges: 0 is the first colour, 1 the last. */
export function ramp(colors: string[], t: number) {
  const at = Math.min(1, Math.max(0, t)) * (colors.length - 1)
  const i = Math.min(colors.length - 2, Math.floor(at))
  return colors.length < 2 ? colors[0] : mixHex(colors[i], colors[i + 1], at - i)
}

/** Bends a line around the brand, ending it where it would pass underneath. */
export function flowAround(env: RenderEnv, points: Pt[]): Pt[][] {
  const out: Pt[][] = [[]]
  let last: Pt | null = null
  for (const p of points) {
    if (env.blocked(...p)) {
      last = null
      continue
    }
    const at = env.push(...p)
    if (!last || Math.hypot(at[0] - last[0], at[1] - last[1]) > env.U * 0.04) out.push([])
    out[out.length - 1].push(at)
    last = at
  }
  return out.filter((x) => x.length > 1)
}

export function dot(x: number, y: number, r: number) {
  const R = r.toFixed(2)
  const D = (r * 2).toFixed(2)
  return `M${f(x - r)} ${f(y)}a${R} ${R} 0 1 0 ${D} 0a${R} ${R} 0 1 0 -${D} 0Z`
}

export const box = (x: number, y: number, r: number) =>
  `M${f(x - r)} ${f(y - r)}h${(r * 2).toFixed(2)}v${(r * 2).toFixed(2)}h-${(r * 2).toFixed(2)}Z`

export const diamond = (x: number, y: number, r: number) =>
  `M${f(x)} ${f(y - r)}L${f(x + r)} ${f(y)}L${f(x)} ${f(y + r)}L${f(x - r)} ${f(y)}Z`

export function plus(x: number, y: number, r: number, arm = 0.3) {
  const a = r * arm
  const [l, s] = [(r - a).toFixed(2), (a * 2).toFixed(2)]
  return `M${f(x - a)} ${f(y - r)}h${s}v${l}h${l}v${s}h-${l}v${l}h-${s}v-${l}h-${l}v-${s}h${l}Z`
}

export function sparkle(x: number, y: number, r: number) {
  const k = r * 0.12
  const q = (cx: number, cy: number, ex: number, ey: number) => `Q${f(cx)} ${f(cy)} ${f(ex)} ${f(ey)}`
  return `M${f(x)} ${f(y - r)}${q(x + k, y - k, x + r, y)}${q(x + k, y + k, x, y + r)}${q(x - k, y + k, x - r, y)}${q(x - k, y - k, x, y - r)}Z`
}

/** Collects same-coloured marks into single paths, which draw and export far faster. */
export class Batch {
  private paths = new Map<string, string[]>()
  add(color: string, d: string) {
    const list = this.paths.get(color)
    if (list) list.push(d)
    else this.paths.set(color, [d])
  }
  draw(s: Surface, paint: (color: string) => Paint = (fill) => ({ fill })) {
    for (const [color, d] of this.paths) s.path(d.join(''), paint(color))
  }
}

/** Deals colours in shuffled rounds so neighbours rarely match. */
export function dealer(colors: string[], rng: () => number) {
  let deck: string[] = []
  let last = ''
  return () => {
    if (!deck.length) deck = shuffled(colors, rng)
    if (deck[0] === last && deck.length > 1) deck.push(deck.shift()!)
    return (last = deck.shift()!)
  }
}

export const TONE_SOURCES = { noise: 'Texture', linear: 'Linear', radial: 'Radial', brand: 'Brand' }
