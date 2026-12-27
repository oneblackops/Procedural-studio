import { hexChannels } from '../../lib/color'
import { createNoise, createRng, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { ui, type Effect } from '../../poster/types'
import { TAU } from './shared'

export interface MeshParams {
  blobs: number; blur: number; spread: number; swirl: number; grain: number; orbit: number; reach: number
  /** x, y pairs placed by hand, -1 where the seed decides. */
  points: number[]
}

const c = ui<MeshParams>()

/** Blob centres as shares of the page, before any orbit. */
export function blobPoints(p: MeshParams, seed: number): Pt[] {
  const rng = createRng(hashSeed(seed, 101))
  const out: Pt[] = []
  for (let i = 0; i < p.blobs; i++) {
    // Best of a few tries keeps colours from piling up.
    let best: Pt = [0.5, 0.5]
    let score = -1
    for (let k = 0; k < 6; k++) {
      const at: Pt = [rng(), rng()]
      const gap = out.reduce((m, [x, y]) => Math.min(m, Math.hypot(x - at[0], y - at[1])), 9)
      if (gap > score) [best, score] = [at, gap]
    }
    out.push(best)
  }
  return out.map(([x, y], i) => {
    const [a, b] = [p.points[i * 2] ?? -1, p.points[i * 2 + 1] ?? -1]
    return a < 0 || b < 0 ? [x, y] : [a, b]
  })
}

export const mesh: Effect<MeshParams> = {
  label: 'Mesh & glass',
  vector: false,
  defaults: { blobs: 5, blur: 0.55, spread: 0.5, swirl: 0.35, grain: 0.25, orbit: 0, reach: 0.1, points: [] },
  layout: { style: 'glass', align: 'left', position: 'middle', corner: 0.035 },
  controls: [
    c.slider('blobs', 'Colour blobs', 3, 8),
    c.slider('blur', 'Blur', 0.05, 1, 0.01),
    c.slider('spread', 'Blob size variation', 0, 1, 0.05),
    c.slider('swirl', 'Swirl', 0, 1.5, 0.05),
    c.slider('grain', 'Grain', 0, 1, 0.01),
    c.slider('reach', 'Orbit distance', 0, 0.4, 0.01),
    c.cycle('orbit', 'Orbit', (p) => p.reach > 0),
  ],
  motion: [{ target: 'p:orbit', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render({ s, W, H, U, pal, seed }, p) {
    const rng = createRng(hashSeed(seed, 102))
    const colors = [...pal.colors, pal.light]
    const blobs = blobPoints(p, seed).map(([x, y], i) => {
      const [turn, dir, size] = [rng() * TAU, rng() < 0.5 ? -1 : 1, 1 + (rng() * 2 - 1) * p.spread * 0.8]
      const a = turn + dir * p.orbit * TAU
      // Offsets start at zero, so hand-placed blobs sit exactly where they were dropped.
      return {
        x: x * W + (Math.cos(a) - Math.cos(turn)) * p.reach * U,
        y: y * H + (Math.sin(a) - Math.sin(turn)) * p.reach * U,
        rgb: hexChannels(colors[i % colors.length]).map((v) => v * v), size,
      }
    })
    const warp = createNoise(hashSeed(seed, 103))
    const f = 1.6 / U
    // Sharp power means hard regions; a low one melts everything together.
    const power = 1 + (1 - p.blur) * 5
    const soft = (U * 0.12 * p.blur) ** 2
    s.pixels?.(W, H, (data, pw, ph, scale) => {
      for (let py = 0; py < ph; py++) {
        const y0 = py / scale
        for (let px = 0; px < pw; px++) {
          const x0 = px / scale
          const x = x0 + warp(x0 * f, y0 * f) * p.swirl * U * 0.25
          const y = y0 + warp(x0 * f + 9, y0 * f + 4) * p.swirl * U * 0.25
          let [r, g, b, sum] = [0, 0, 0, 0]
          for (const q of blobs) {
            const d = ((x - q.x) ** 2 + (y - q.y) ** 2 + soft) / (q.size * U * U)
            const w = 1 / d ** power
            r += q.rgb[0] * w
            g += q.rgb[1] * w
            b += q.rgb[2] * w
            sum += w
          }
          const o = (py * pw + px) * 4
          data[o] = Math.sqrt(r / sum)
          data[o + 1] = Math.sqrt(g / sum)
          data[o + 2] = Math.sqrt(b / sum)
          data[o + 3] = 255
        }
      }
    }, 0.12 + 0.2 * (1 - p.blur))
    if (p.grain > 0) s.grain(W, H, p.grain, hashSeed(seed, 104))
  },
}
