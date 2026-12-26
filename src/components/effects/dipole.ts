import { mixHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import type { Effect } from '../../poster/types'

/** Closed outline around a polyline, `half` to each side, with square ends. */
function ribbon(points: Pt[], half: number): string {
  const left: string[] = []
  const right: string[] = []
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)]
    const [bx, by] = points[Math.min(points.length - 1, i + 1)]
    const len = Math.hypot(bx - ax, by - ay) || 1
    const nx = (-(by - ay) / len) * half
    const ny = ((bx - ax) / len) * half
    left.push(`${(x + nx).toFixed(1)} ${(y + ny).toFixed(1)}`)
    right.unshift(`${(x - nx).toFixed(1)} ${(y - ny).toFixed(1)}`)
  })
  return `M${[...left, ...right].join('L')}Z`
}

export const dipole: Effect<'dipole'> = {
  id: 'dipole',
  label: 'Field lines',
  vector: true,
  defaults: {
    lines: 16, growth: 1.3, hole: 0.09, segment: 0.16, gap: 0.012, thickness: 0.012, highlight: 0.22,
    multicolor: false, outline: true, outlineOpacity: 0.3, rotate: 0,
  },
  text: { show: false, headline: 'Everything pulls toward the center.', sub: '', position: 'bottom', panel: true },
  textStyle: 'free',
  controls: [
    { type: 'slider', key: 'lines', label: 'Field lines', min: 3, max: 40 },
    { type: 'slider', key: 'growth', label: 'Line spacing', min: 1.08, max: 2, step: 0.01 },
    { type: 'slider', key: 'hole', label: 'Centre void', min: 0.01, max: 0.4, step: 0.01 },
    { type: 'slider', key: 'segment', label: 'Segment length', min: 0.02, max: 0.6, step: 0.01 },
    { type: 'slider', key: 'gap', label: 'Segment gap', min: 0, max: 0.08, step: 0.002 },
    { type: 'slider', key: 'thickness', label: 'Thickness', min: 0.002, max: 0.05, step: 0.001 },
    { type: 'slider', key: 'highlight', label: 'Highlighted', min: 0, max: 1, step: 0.01 },
    { type: 'toggle', key: 'multicolor', label: 'Use every palette colour' },
    { type: 'toggle', key: 'outline', label: 'Outline other segments' },
    { type: 'slider', key: 'outlineOpacity', label: 'Outline strength', min: 0.05, max: 1, step: 0.05, when: (p) => p.outline },
    { type: 'slider', key: 'rotate', label: 'Rotate', unit: '°', min: -90, max: 90 },
  ],
  ground: () => 'dark',
  render({ s, W, H, U, pal, seed }, p) {
    s.rect(0, 0, W, H, { fill: pal.ground })
    const rng = createRng(hashSeed(seed, 41))
    const turn = (p.rotate * Math.PI) / 180
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const hole = p.hole * U
    const reach = Math.hypot(W, H) / 2 + U * 0.05
    const half = (p.thickness * U) / 2
    const faint = mixHex(pal.ground, pal.fg, p.outlineOpacity)
    const outlines: string[] = []
    const lit = new Map<string, string[]>()

    for (const side of [-1, 1]) {
      for (let i = 0; i < p.lines; i++) {
        // Dipole field line: r = L sin²θ. L grows geometrically outwards.
        const L = hole * 1.25 * p.growth ** i
        const along: { p: Pt; at: number }[] = []
        const pieces: { p: Pt; at: number }[][] = []
        let at = 0
        const steps = Math.min(2400, Math.max(120, Math.round(L / 4)))
        for (let k = 0; k <= steps; k++) {
          const theta = (Math.PI * k) / steps
          const r = L * Math.sin(theta) ** 2
          if (r < hole || r > reach) {
            if (along.length > 1) pieces.push(along.splice(0))
            along.length = 0
            continue
          }
          const x = r * Math.cos(theta)
          const y = side * r * Math.sin(theta)
          const point: Pt = [W / 2 + x * cos - y * sin, H / 2 + x * sin + y * cos]
          const last = along.at(-1)
          if (last) at += Math.hypot(point[0] - last.p[0], point[1] - last.p[1])
          along.push({ p: point, at })
        }
        if (along.length > 1) pieces.push(along)

        for (const piece of pieces) {
          const end = piece[piece.length - 1].at
          let from = piece[0].at
          let cursor = 0
          const pointAt = (d: number): Pt => {
            while (cursor < piece.length - 2 && piece[cursor + 1].at < d) cursor++
            const [a, b] = [piece[cursor], piece[cursor + 1]]
            const t = Math.min(1, Math.max(0, (d - a.at) / (b.at - a.at || 1)))
            return [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t]
          }
          while (from < end) {
            const length = p.segment * U * (0.45 + rng() * 1.1) * Math.min(1.6, 0.4 + L / U)
            let to = Math.min(end, from + length)
            if (end - to < p.segment * U * 0.2) to = end
            const isLit = rng() < p.highlight
            const hue = Math.floor(rng() * pal.colors.length)
            const n = Math.max(2, Math.ceil((to - from) / 9))
            const points = Array.from({ length: n + 1 }, (_, k) => pointAt(from + ((to - from) * k) / n))
            if (to - from > half) {
              if (isLit) {
                const color = p.multicolor ? pal.colors[hue] : pal.accent
                lit.set(color, [...(lit.get(color) ?? []), ribbon(points, half)])
              } else if (p.outline) {
                outlines.push(ribbon(points, half))
              }
            }
            from = to + p.gap * U
          }
        }
      }
    }
    if (outlines.length) s.path(outlines.join(''), { stroke: faint, width: U * 0.0013 })
    for (const [color, d] of lit) s.path(d.join(''), { fill: color })
  },
}
