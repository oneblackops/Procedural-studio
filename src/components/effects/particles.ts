import { createNoise, createRng, fbm, hashSeed } from '../../lib/random'
import { readableOn } from '../../poster/colors'
import { FONTS } from '../../poster/text'
import { ui, type Effect, type Rect } from '../../poster/types'
import { Batch, box, dot, loop, plus, TAU, TONE_SOURCES } from './shared'

interface P {
  distribution: string; density: number; rows: number; groups: number; amplitude: number; frequency: number; spread: number
  shape: string; dotSize: number; jitter: number; colorShare: number; phase: number
  source: string; contrast: number; sourceScale: number; angle: number; invert: boolean
  hud: boolean; boxes: number; callouts: boolean
}

const c = ui<P>()
export const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64)
const dither = (p: P) => p.distribution === 'bayer' || p.distribution === 'floyd'
const toned = (p: P) => dither(p) || p.source !== 'none'

export const particles: Effect<P> = {
  label: 'Dots & dither',
  vector: true,
  defaults: {
    distribution: 'waves', density: 70, rows: 13, groups: 3, amplitude: 0.09, frequency: 1.1, spread: 0.2,
    shape: 'circle', dotSize: 1, jitter: 0.25, colorShare: 0.4, phase: 0,
    source: 'none', contrast: 1.6, sourceScale: 1, angle: 90, invert: false,
    hud: false, boxes: 3, callouts: true,
  },
  layout: { style: 'card', align: 'center', position: 'middle', size: 0.8 },
  tiles: true,
  repels: true,
  showsBrand: (p) => p.shape === 'brand' || p.source === 'brand',
  controls: [
    c.choice('distribution', 'Distribution', {
      waves: 'Sine waves', noise: 'Noise field', burst: 'Radial burst', swarm: 'Swarm', bayer: 'Bayer dither', floyd: 'Floyd dither',
    }, 2),
    c.slider('density', 'Density', 15, 180),
    c.slider('groups', 'Waves or clusters', 1, 12, 1, (p) => p.distribution === 'waves' || p.distribution === 'swarm'),
    c.slider('rows', 'Rows per wave', 2, 40, 1, (p) => p.distribution === 'waves'),
    c.slider('amplitude', 'Wave height', 0, 0.3, 0.01, (p) => !dither(p)),
    c.slider('frequency', 'Frequency', 0.2, 5, 0.1, (p) => !dither(p)),
    c.slider('spread', 'Spread', 0.02, 0.6, 0.01, (p) => p.distribution === 'waves' || p.distribution === 'swarm'),
    c.slider('jitter', 'Scatter', 0, 1, 0.05, (p) => !dither(p)),
    c.cycle('phase', 'Phase'),
    c.heading('Dots'),
    c.choice('shape', 'Dot shape', { circle: 'Circle', square: 'Square', cross: 'Cross', brand: 'Brand' }),
    c.slider('dotSize', 'Dot size', 0.3, 6, 0.1),
    c.slider('colorShare', 'Coloured dots', 0, 1, 0.05),
    c.heading('Image source'),
    c.choice('source', 'Picture', { none: 'None', ...TONE_SOURCES }, 3),
    c.slider('contrast', 'Contrast', 0.3, 5, 0.1, toned),
    c.slider('sourceScale', 'Picture size', 0.3, 3, 0.05, toned),
    c.slider('angle', 'Gradient angle', 0, 360, 5, (p) => p.source === 'linear', '°'),
    c.toggle('invert', 'Invert', toned),
    c.heading('Overlay'),
    c.toggle('hud', 'Callouts'),
    c.slider('boxes', 'Box count', 1, 8, 1, (p) => p.hud),
    c.toggle('callouts', 'Numbered callouts', (p) => p.hud),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, seed } = env
    const rng = createRng(hashSeed(seed, 31))
    const noise = createNoise(hashSeed(seed, 32))
    const batch = new Batch()
    const shape = env.tiling ? 'brand' : p.shape
    const hues = Math.min(3, pal.colors.length)
    const wantsTone = toned(p)
    const tone = wantsTone
      ? env.tone({ source: p.source === 'none' ? 'noise' : p.source, contrast: p.contrast, invert: p.invert, scale: p.sourceScale, angle: p.angle, phase: p.phase })
      : null

    const put = (x0: number, y0: number, r: number, tinted: boolean, pick: number) => {
      const [x, y] = env.push(x0, y0)
      if (x < -r || x > W + r || y < -r || y > H + r) return
      if (tone && !dither(p)) r *= Math.sqrt(tone(x0, y0)) * 1.3
      if (r < U * 0.0004) return
      const color = tinted ? pal.colors[Math.floor(pick * pick * hues)] : pal.fg
      if (shape === 'brand') env.glyph(x, y, r * 5, color)
      else batch.add(color, shape === 'square' ? box(x, y, r * 0.9) : shape === 'cross' ? plus(x, y, r * 1.3, 0.22) : dot(x, y, r))
    }
    const size = U * 0.0032 * p.dotSize

    if (dither(p)) {
      const step = U / p.density
      const cols = Math.ceil(W / step)
      const rows = Math.ceil(H / step)
      const [ox, oy] = [(W - cols * step) / 2, (H - rows * step) / 2]
      const map = new Float32Array(cols * rows)
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) map[r * cols + q] = tone!(ox + (q + 0.5) * step, oy + (r + 0.5) * step)
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
          const v = map[r * cols + q]
          const on = p.distribution === 'bayer' ? v > BAYER[(r & 7) * 8 + (q & 7)] : v > 0.5
          if (p.distribution === 'floyd') {
            const error = v - (on ? 1 : 0)
            if (q + 1 < cols) map[r * cols + q + 1] += (error * 7) / 16
            if (r + 1 < rows) {
              if (q) map[(r + 1) * cols + q - 1] += (error * 3) / 16
              map[(r + 1) * cols + q] += (error * 5) / 16
              if (q + 1 < cols) map[(r + 1) * cols + q + 1] += error / 16
            }
          }
          if (!on) continue
          const pick = hashSeed(seed, q >> 2, r >> 2) / 0x7fffffff
          put(ox + (q + 0.5) * step, oy + (r + 0.5) * step, step * 0.42 * p.dotSize, noise(q * 0.08, r * 0.08) * 0.5 + 0.5 < p.colorShare, pick)
        }
      }
    } else if (p.distribution === 'waves') {
      const cols = Math.round((p.density * W) / U)
      for (let w = 0; w < p.groups; w++) {
        const start = rng() * TAU
        const pinch = rng() * TAU
        const lean = (rng() - 0.5) * 0.25
        const baseY = H * ((w + 0.5) / p.groups + (rng() - 0.5) * 0.12)
        const freq = p.frequency * (0.8 + rng() * 0.4) * (W / U)
        for (let r = 0; r < p.rows; r++) {
          const v = (r / (p.rows - 1)) * 2 - 1
          for (let q = 0; q < cols; q++) {
            const u = (q + 0.5) / cols
            const a = u * freq * TAU
            // The sheet twists: rows converge where `open` nears zero and fan out between.
            const open = Math.sin(a * 0.5 + pinch + Math.sin(p.phase * TAU) * 0.7)
            const [jx, jy, js] = [rng() - 0.5, rng() - 0.5, rng()]
            const [tint, pick] = [rng(), rng()]
            put(
              u * W * 1.1 - W * 0.05 + v * open * U * 0.05 + jx * p.jitter * U * 0.04,
              baseY + (u - 0.5) * lean * H + Math.sin(a + start + v * 0.6 - p.phase * TAU) * p.amplitude * H + v * open * p.spread * H + jy * p.jitter * U * 0.04,
              size * (0.65 + (1 - Math.abs(open)) * 1.1 + js * 0.35),
              tint < p.colorShare + noise(u * 9, v * 2 + w * 5) * 0.35 * p.colorShare, pick,
            )
          }
        }
      }
    } else if (p.distribution === 'noise') {
      const step = U / p.density
      const [ox, oy] = loop(p.phase, 0.35)
      const k = (p.frequency * 1.6) / U
      for (let y = -step; y < H + step; y += step) {
        for (let x = -step; x < W + step; x += step) {
          const [jx, jy, tint, pick] = [rng() - 0.5, rng() - 0.5, rng(), rng()]
          const n1 = fbm(noise, x * k + ox, y * k + oy, 2)
          const n2 = fbm(noise, x * k + 31 + oy, y * k - 17 + ox, 2)
          const reach = p.amplitude * U
          put(
            x + n1 * reach + jx * step * p.jitter * 2, y + n2 * reach + jy * step * p.jitter * 2,
            size * Math.max(0, 0.9 + n1 * 1.5), tint < p.colorShare + n2 * 0.5 * p.colorShare, pick,
          )
        }
      }
    } else if (p.distribution === 'burst') {
      const reach = Math.hypot(W, H) / 2
      const arms = Math.round(p.density * 1.6)
      for (let i = 0; i < p.density * 45; i++) {
        const [arm, start, jx, js, tint, pick] = [Math.floor(rng() * arms), rng(), rng() - 0.5, rng(), rng(), rng()]
        const t = (start + p.phase) % 1
        const a = ((arm + jx * p.jitter * 2) / arms) * TAU
        const r = reach * (0.06 + t ** 1.4) * (1 + Math.sin(a * Math.round(p.frequency * 4)) * p.amplitude * 2)
        put(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, size * (0.5 + t * 1.8 + js * 0.4) * Math.min(1, t * 8, (1 - t) * 8), tint < p.colorShare, pick)
      }
    } else {
      for (let g = 0; g < p.groups; g++) {
        const [cx, cy] = [W * (0.12 + rng() * 0.76), H * (0.12 + rng() * 0.76)]
        const spread = p.spread * U * (0.5 + rng())
        const dir = rng() < 0.5 ? -1 : 1
        const count = Math.round((p.density * 24) / Math.sqrt(p.groups))
        for (let i = 0; i < count; i++) {
          const [u1, u2, js, tint, pick] = [rng(), rng(), rng(), rng(), rng()]
          const r = spread * (Math.sqrt(-Math.log(1 - u1 * 0.98)) * (0.4 + p.jitter) + 0.1)
          const a = u2 * TAU + dir * p.phase * TAU
          const squash = 1 + Math.sin(a * Math.round(p.frequency * 2 + 1)) * p.amplitude * 2
          put(cx + Math.cos(a) * r * squash, cy + Math.sin(a) * r * squash, size * (0.6 + js), tint < p.colorShare, pick)
        }
      }
    }
    batch.draw(s)
  },
  overlay({ s, W, H, U, pal, seed, textRect, hidden }, p) {
    if (!p.hud) return
    const rng = createRng(hashSeed(seed, 33))
    const boxColor = pal.colors[2 % pal.colors.length]
    const nodeColor = pal.colors[1 % pal.colors.length]
    const nodeInk = readableOn(nodeColor, pal.light, pal.dark)
    const placed: Rect[] = []
    const hits = (o: Rect, x: number, y: number, w: number, h: number, pad: number) =>
      x < o.x + o.w + pad && o.x < x + w + pad && y < o.y + o.h + pad && o.y < y + h + pad
    for (let i = 0; i < p.boxes; i++) {
      for (let tries = 0; tries < 60; tries++) {
        const w = U * (0.16 + rng() * 0.14)
        const h = U * (0.16 + rng() * 0.16)
        const x = U * 0.06 + rng() * (W - w - U * 0.12)
        const y = U * 0.06 + rng() * (H - h - U * 0.12)
        if (placed.some((o) => hits(o, x, y, w, h, 40)) || (textRect && hits(textRect, x, y, w, h, U * 0.02) && tries < 50)) continue
        placed.push({ x, y, w, h })
        s.rect(x, y, w, h, { stroke: boxColor, width: U * 0.002 })
        for (const [ax, ay] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) s.path(box(ax, ay, U * 0.005), { fill: boxColor })
        if (p.callouts) {
          const r = U * 0.0165
          const [ax, ay] = [x + w * (0.25 + rng() * 0.2), y + h * (0.55 + rng() * 0.3)]
          const [bx, by] = [x + w * (0.65 + rng() * 0.25), y + h * (0.15 + rng() * 0.3)]
          s.path(`M${ax} ${ay}L${bx} ${by}`, { stroke: nodeColor, width: U * 0.0025 })
          for (const [nx, ny, n] of [[ax, ay, i * 2 + 1], [bx, by, i * 2 + 2]]) {
            s.circle(nx, ny, r, { fill: nodeColor })
            if (!hidden) s.text(String(n), nx, ny + r * 0.36, { family: FONTS.sans.family, size: r * 1.1, weight: 500, fill: nodeInk, align: 'center' })
          }
        }
        break
      }
    }
  },
}
