import { hexChannels, luminance } from '../../lib/color'
import { createNoise, fbm, hashSeed } from '../../lib/random'
import { ui, type Effect } from '../../poster/types'
import { ramp, TAU } from './shared'

interface P {
  warp: number; layers: string; scale: number; octaves: number; contrast: number
  look: string; steps: number; soft: number; sheen: number; order: string; offset: number; flow: number; phase: number
}

const c = ui<P>()
const banded = (p: P) => p.look !== 'smooth'

/** Noise bent by more noise. Only the bending moves, so the folds flow instead of sliding past. */
export const warped: Effect<P> = {
  label: 'Domain-warped noise',
  vector: false,
  defaults: {
    warp: 1.3, layers: 'two', scale: 1.5, octaves: 3, contrast: 1.2,
    look: 'smooth', steps: 9, soft: 0, sheen: 0.5, order: 'tone', offset: 0, flow: 0.3, phase: 0,
  },
  layout: { style: 'none', align: 'left', position: 'bottom' },
  controls: [
    c.slider('warp', 'Warp intensity', 0, 4, 0.05),
    c.choice('layers', 'Warp levels', { one: 'One', two: 'Two' }),
    c.slider('scale', 'Zoom', 0.25, 4, 0.05),
    c.slider('octaves', 'Octaves', 1, 5),
    c.slider('offset', 'Seed offset', 0, 100),
    c.heading('Colour'),
    c.choice('look', 'Colour bands', { smooth: 'Smooth', bands: 'Posterised', lines: 'Contours' }),
    c.slider('steps', 'Band steps', 2, 32, 1, banded),
    c.slider('soft', 'Band softness', 0, 1, 0.05, (p) => p.look === 'bands'),
    c.slider('contrast', 'Contrast', 0.3, 3, 0.05),
    c.slider('sheen', 'Silk sheen', 0, 1, 0.05, (p) => !banded(p)),
    c.choice('order', 'Colour order', { tone: 'Dark to light', palette: 'As in palette' }),
    c.heading('Movement'),
    c.slider('flow', 'Flow distance', 0.05, 1.5, 0.05),
    c.cycle('phase', 'Flow'),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render({ s, W, H, U, pal, seed }, p) {
    const noise = createNoise(hashSeed(seed, 171, p.offset))
    const stops = [...new Set([pal.ground, ...pal.colors, pal.fg])]
    if (p.order === 'tone') stops.sort((a, b) => luminance(a) - luminance(b))
    const size = 1024
    const table = new Float32Array((size + 1) * 3)
    for (let i = 0; i <= size; i++) table.set(hexChannels(ramp(stops, i / size)), i * 3)
    const line = hexChannels(pal.dark)
    const f = 1.5 / (U * p.scale)
    // Each bend circles from its own starting angle, and all are back in place when the loop ends.
    const ring = (at: number) => {
      const a = at * TAU
      return [(Math.cos(a + p.phase * TAU) - Math.cos(a)) * p.flow * 0.5, (Math.sin(a + p.phase * TAU) - Math.sin(a)) * p.flow * 0.5]
    }
    const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = [ring(0), ring(0.37), ring(0.61), ring(0.85)]
    const fine = Math.min(2, p.octaves)
    const two = p.layers === 'two'
    const value = (X: number, Y: number) => {
      const [x, y] = [(X - W / 2) * f + 20, (Y - H / 2) * f + 20]
      let u = fbm(noise, x + ax, y + ay, fine)
      let v = fbm(noise, x + 5.2 + bx, y + 1.3 + by, fine)
      if (two) {
        const [qx, qy] = [x + p.warp * u, y + p.warp * v]
        u = fbm(noise, qx + 1.7 + cx, qy + 9.2 + cy, fine)
        v = fbm(noise, qx + 8.3 + dx, qy + 2.8 + dy, fine)
      }
      return 0.5 + 0.5 * Math.tanh(fbm(noise, x + p.warp * u, y + p.warp * v, p.octaves) * p.contrast * 2)
    }

    s.pixels?.(W, H, (data, pw, ph, scale) => {
      // The field is smooth, so it is worked out on a coarse grid. Colours and band edges are exact per pixel.
      const gap = Math.max(2, Math.min(3.2, 1 + p.scale) * scale)
      const [cols, rows] = [Math.ceil(pw / gap) + 2, Math.ceil(ph / gap) + 2]
      const field = new Float32Array(cols * rows)
      for (let j = 0, o = 0; j < rows; j++) for (let i = 0; i < cols; i++) field[o++] = value((i * gap) / scale, (j * gap) / scale)
      const lit = p.sheen * U * 0.11 * scale / gap
      const ink = Math.max(0.6, U * 0.0013 * scale)
      for (let py = 0, o = 0; py < ph; py++) {
        const gy = py / gap
        const y0 = Math.floor(gy)
        const v = gy - y0
        for (let px = 0; px < pw; px++, o += 4) {
          const gx = px / gap
          const x0 = Math.floor(gx)
          const u = gx - x0
          const k = y0 * cols + x0
          const [a, b, q, r] = [field[k], field[k + 1], field[k + cols], field[k + cols + 1]]
          const top = a + (b - a) * u
          const low = q + (r - q) * u
          const t = top + (low - top) * v
          const sx = b - a + (r - q - b + a) * v
          const sy = low - top
          let at = t
          let edge = 0
          if (p.look !== 'smooth') {
            const level = t * p.steps
            const near = Math.round(level)
            // Pixels from here to the closest band edge.
            const away = ((level - near) * gap) / (Math.sqrt(sx * sx + sy * sy) * p.steps + 1e-6)
            const inner = near > 0 && near < p.steps
            const blur = p.look === 'bands' ? p.soft : 0
            const mixed = Math.min(1, Math.max(0, blur > 0 ? Math.max(-1, Math.min(1, (level - near) / blur)) * 0.5 + 0.5 : away + 0.5))
            const band = inner ? near - 1 + mixed : near ? p.steps - 1 : 0
            at = band / (p.steps - 1)
            if (p.look === 'lines' && inner) edge = Math.min(1, Math.max(0, ink - Math.abs(away) + 0.5))
          }
          const c0 = Math.round(Math.min(1, Math.max(0, at)) * size) * 3
          // Light falls from the top left across the folds.
          const shade = p.look === 'smooth' ? 1 - Math.tanh((sx + sy) * lit) * 0.45 * Math.min(1, p.sheen * 2) : 1
          data[o] = table[c0] * shade * (1 - edge) + line[0] * edge
          data[o + 1] = table[c0 + 1] * shade * (1 - edge) + line[1] * edge
          data[o + 2] = table[c0 + 2] * shade * (1 - edge) + line[2] * edge
          data[o + 3] = 255
        }
      }
    }, 2)
  },
}
