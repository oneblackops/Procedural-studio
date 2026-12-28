import { hexChannels, luminance } from '../../lib/color'
import { createNoise, createRng, fbm, hashSeed } from '../../lib/random'
import { ui, type Effect } from '../../poster/types'
import { paintPicture, type PaintingParams } from './painting'
import { loop } from './shared'

interface P extends PaintingParams {
  source: string
  bands: number; colors: number; angle: number; flow: number; grass: number
}

const c = ui<P>()
const bands = (p: P) => p.source !== 'image'
const image = (p: P) => !bands(p)

export const painterly: Effect<P> = {
  label: 'Painterly grain',
  vector: false,
  slow: true,
  defaults: {
    bands: 7, colors: 7, angle: 0, flow: 0.9, fray: 0.5, grass: 0.5, patches: 0.4, splatter: 0.35, stipple: 0.15, scale: 1, drift: 0,
    source: 'bands', fit: 'fit', zoom: 1, density: 1, levels: 10, snap: 'original', crisp: 0.6, ink: 0, texture: 0.5,
  },
  layout: { style: 'card', align: 'center', position: 'middle', corner: 0.004, rule: true },
  showsBrand: image,
  controls: [
    c.choice('source', 'Input source', { bands: 'Procedural bands', image: 'Uploaded image / SVG' }, 1),
    c.slider('bands', 'Bands', 2, 16, 1, bands),
    c.slider('colors', 'Pigments', 2, 12, 1, bands),
    c.slider('angle', 'Angle', -90, 90, 1, bands, '°'),
    c.slider('flow', 'Rolling hills', 0, 3, 0.05, bands),
    c.cycle('drift', 'Hill drift', (p) => bands(p) && p.flow > 0),
    c.choice('fit', 'Picture size', { fit: 'Fit', fill: 'Fill', center: 'Centre' }, undefined, image),
    c.slider('zoom', 'Zoom', 0.2, 4, 0.05, image),
    c.choice('snap', 'Paint colours', { original: 'Original', palette: 'Brand palette' }, undefined, image),
    c.slider('levels', 'Colour levels', 2, 24, 1, image),
    c.slider('crisp', 'Keep edges', 0, 1, 0.05, image),
    c.slider('ink', 'Ink outline', 0, 1, 0.05, image),
    c.heading('Brush'),
    c.slider('scale', 'Brush size', 0.4, 3, 0.1),
    c.slider('density', 'Stroke density', 0, 3, 0.05, image),
    c.cycle('drift', 'Brush movement', (p) => image(p) && p.density > 0),
    c.slider('fray', 'Frayed edges', 0, 2, 0.05),
    c.slider('grass', 'Upright strokes', 0, 1, 0.05, bands),
    c.slider('patches', 'Worn pigment', 0, 1, 0.05, bands),
    c.slider('patches', 'Dry brush', 0, 1, 0.05, image),
    c.slider('splatter', 'Splatter', 0, 1, 0.05),
    c.slider('stipple', 'Stipple', 0, 1, 0.05),
    c.slider('texture', 'Texture grain', 0, 1, 0.05, image),
  ],
  motion: [{ target: 'p:drift', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    if (image(p) && env.asset) return paintPicture(env, env.asset, p)
    const { s, W, H, U, pal, seed } = env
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
    const turn = (p.angle * Math.PI) / 180
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    // Length of the page measured across the bands.
    const span = Math.abs(W * sin) + Math.abs(H * cos)
    const [ox, oy] = loop(p.drift, 0.3)

    s.pixels?.(W, H, (data, pw, ph, scale) => {
      for (let py = 0; py < ph; py++) {
        const Y = py / scale - H / 2
        for (let px = 0; px < pw; px++) {
          const X = px / scale - W / 2
          const down = Y * cos - X * sin + span / 2
          const v = down / span
          const y = down * k
          const x = (X * cos + Y * sin + W / 2) * k
          // Coarse position decides brush direction, so strokes do not break mid-band.
          const roll = fbm(hills, x * 0.0022 + ox, y * 0.0011 + oy, 2) * p.flow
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
          if (p.stipple > 0 && spots(x * 0.31 + 20, y * 0.31 + 60) > 1.02 - p.stipple * 0.55) color = bands[Math.max(0, band - 1)]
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
}
