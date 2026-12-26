import { hexChannels, luminance } from '../../lib/color'
import { createNoise, createRng, fbm, hashSeed } from '../../lib/random'
import { drawCard } from '../../poster/text'
import type { Effect } from '../../poster/types'

export const painterly: Effect<'painterly'> = {
  id: 'painterly',
  label: 'Painterly grain',
  vector: false,
  defaults: {
    bands: 7, flow: 0.9, fray: 0.5, grass: 0.5, patches: 0.4, splatter: 0.35, scale: 1, colors: 7, corner: 0.004, divider: true,
  },
  text: {
    headline: 'Long Meadow', sub: 'Field notes from the slow season, gathered on foot and set down in colour.',
    font: 'serif', align: 'center', position: 'middle',
  },
  textStyle: 'card',
  controls: [
    { type: 'slider', key: 'bands', label: 'Layers', min: 2, max: 16 },
    { type: 'slider', key: 'colors', label: 'Pigments', min: 2, max: 12 },
    { type: 'slider', key: 'flow', label: 'Rolling hills', min: 0, max: 3, step: 0.05 },
    { type: 'slider', key: 'fray', label: 'Frayed edges', min: 0, max: 2, step: 0.05 },
    { type: 'slider', key: 'grass', label: 'Upright strokes', min: 0, max: 1, step: 0.05 },
    { type: 'slider', key: 'patches', label: 'Worn pigment', min: 0, max: 1, step: 0.05 },
    { type: 'slider', key: 'splatter', label: 'Splatter', min: 0, max: 1, step: 0.05 },
    { type: 'slider', key: 'scale', label: 'Brush size', min: 0.4, max: 3, step: 0.1 },
    { type: 'toggle', key: 'divider', label: 'Card rules' },
    { type: 'slider', key: 'corner', label: 'Card corners', min: 0, max: 0.08, step: 0.002 },
  ],
  ground: () => 'light',
  render({ s, W, H, U, pal, seed }, p) {
    s.rect(0, 0, W, H, { fill: pal.ground })
    const rng = createRng(hashSeed(seed, 81))
    const pigments = [...new Set([...pal.colors, pal.dark, pal.light])].slice(0, 12)
    const pool = pigments.slice(0, Math.max(2, p.colors)).map((hex) => ({ rgb: hexChannels(hex), lum: luminance(hex) }))
    // Lighter up high and darker below reads as sky over land.
    const bands = Array.from({ length: p.bands + 2 }, (_, i) => {
      const want = 0.75 - (i / (p.bands + 1)) * 0.75
      const near = pool.map((c, index) => ({ index, d: Math.abs(c.lum - want) + rng() * 0.6 })).sort((a, b) => a.d - b.d)
      return near[0].index
    })
    for (let i = 1; i < bands.length; i++) {
      if (bands[i] === bands[i - 1]) bands[i] = (bands[i] + 1 + Math.floor(rng() * (pool.length - 1))) % pool.length
    }
    const under = bands.map(() => Math.floor(rng() * pool.length))
    const lean = bands.map(() => rng())
    const [hills, brush, wear, spots] = [82, 83, 84, 85].map((k) => createNoise(hashSeed(seed, k)))
    const k = 1000 / U / p.scale

    s.pixels?.(W, H, (data, pw, ph, scale) => {
      for (let py = 0; py < ph; py++) {
        const Y = py / scale
        const v = Y / H
        const y = Y * k
        for (let px = 0; px < pw; px++) {
          const x = (px / scale) * k
          // Coarse position decides brush direction, so strokes do not break mid-band.
          const roll = fbm(hills, x * 0.0022, y * 0.0011, 2) * p.flow
          const level = v * p.bands + roll
          const zone = Math.min(bands.length - 1, Math.max(0, Math.floor(level)))
          const lift = Math.min(1, Math.max(0, (p.grass * (0.35 + v * 0.9) - lean[zone]) * 4 + 0.5))
          const upright = lift > 0.5
          let stroke = 0
          if (lift > 0) stroke += fbm(brush, x * 0.085, y * 0.011, 3) * lift
          if (lift < 1) stroke += fbm(brush, x * 0.013, y * 0.075, 3) * (1 - lift)
          const tooth = spots(x * 0.42, y * 0.42)
          const edge = level + (stroke * 0.75 + tooth * 0.14) * p.fray
          const band = Math.min(bands.length - 1, Math.max(0, Math.floor(edge)))
          let color = bands[band]
          const worn = fbm(wear, x * (upright ? 0.03 : 0.006), y * (upright ? 0.006 : 0.026), 3) + stroke * 0.35 + tooth * 0.22
          if (worn > 1.15 - p.patches * 0.95) color = under[band]
          else if (worn < -1.25 + p.patches * 0.7) color = bands[Math.min(bands.length - 1, band + 1)]
          if (p.splatter > 0) {
            const cluster = hills(x * 0.007 + 40, y * 0.007)
            if (spots(x * 0.16 + 90, y * 0.16) + cluster * 0.35 > 1.08 - p.splatter * 0.5) color = under[(band + 3) % under.length]
          }
          const shade = 1 + (tooth * 0.5 + stroke * 0.5) * 0.05
          const { rgb } = pool[color]
          const o = (py * pw + px) * 4
          data[o] = rgb[0] * shade
          data[o + 1] = rgb[1] * shade
          data[o + 2] = rgb[2] * shade
          data[o + 3] = 255
        }
      }
    })
  },
  overlay(env, p) {
    const { pal, U } = env
    drawCard(env, { radius: p.corner * U, fill: luminance(pal.light) > 0.4 ? pal.light : '#ffffff', divider: p.divider, tall: true })
  },
}
