import { createNoise, createRng, hashSeed } from '../../lib/random'
import { readableOn } from '../../poster/colors'
import { drawCard, FONTS } from '../../poster/text'
import type { Effect, Rect } from '../../poster/types'

const dot = (x: number, y: number, r: number) => {
  const R = r.toFixed(1)
  return `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${R} ${R} 0 1 0 ${(r * 2).toFixed(1)} 0a${R} ${R} 0 1 0 ${(-r * 2).toFixed(1)} 0`
}

export const particles: Effect<'particles'> = {
  id: 'particles',
  label: 'Particle waves',
  vector: true,
  defaults: {
    waves: 3, rows: 13, density: 70, amplitude: 0.09, frequency: 1.1, spread: 0.2, dotSize: 1, jitter: 0.25,
    colorShare: 0.4, boxes: 3, nodes: true,
  },
  text: { headline: 'UNDERTOW', sub: 'A quieter way to move a lot of signal.', font: 'sans', align: 'center', position: 'middle', size: 0.8 },
  textStyle: 'card',
  controls: [
    { type: 'slider', key: 'waves', label: 'Waves', min: 1, max: 8 },
    { type: 'slider', key: 'rows', label: 'Rows per wave', min: 2, max: 40 },
    { type: 'slider', key: 'density', label: 'Dots per row', min: 15, max: 180 },
    { type: 'slider', key: 'amplitude', label: 'Wave height', min: 0, max: 0.3, step: 0.01 },
    { type: 'slider', key: 'frequency', label: 'Frequency', min: 0.2, max: 5, step: 0.1 },
    { type: 'slider', key: 'spread', label: 'Spread', min: 0.02, max: 0.6, step: 0.01 },
    { type: 'slider', key: 'dotSize', label: 'Dot size', min: 0.3, max: 4, step: 0.1 },
    { type: 'slider', key: 'jitter', label: 'Scatter', min: 0, max: 1, step: 0.05 },
    { type: 'slider', key: 'colorShare', label: 'Coloured dots', min: 0, max: 1, step: 0.05 },
    { type: 'slider', key: 'boxes', label: 'Bounding boxes', min: 0, max: 8 },
    { type: 'toggle', key: 'nodes', label: 'Numbered nodes' },
  ],
  ground: () => 'dark',
  render({ s, W, H, U, pal, seed }, p) {
    s.rect(0, 0, W, H, { fill: pal.ground })
    const rng = createRng(hashSeed(seed, 31))
    const noise = createNoise(hashSeed(seed, 32))
    const batches = new Map<string, string[]>()
    const put = (color: string, d: string) => {
      const list = batches.get(color)
      if (list) list.push(d)
      else batches.set(color, [d])
    }
    const cols = Math.round((p.density * W) / U)
    for (let w = 0; w < p.waves; w++) {
      const phase = rng() * Math.PI * 2
      const pinch = rng() * Math.PI * 2
      const lean = (rng() - 0.5) * 0.25
      const baseY = H * ((w + 0.5) / p.waves + (rng() - 0.5) * 0.12)
      const freq = p.frequency * (0.8 + rng() * 0.4) * (W / U)
      for (let r = 0; r < p.rows; r++) {
        const v = p.rows === 1 ? 0 : (r / (p.rows - 1)) * 2 - 1
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols
          const a = u * freq * Math.PI * 2
          // The sheet twists: rows converge where `open` nears zero and fan out between.
          const open = Math.sin(a * 0.5 + pinch)
          const x = u * W * 1.1 - W * 0.05 + v * open * U * 0.05 + (rng() - 0.5) * p.jitter * U * 0.04
          const y =
            baseY + (u - 0.5) * lean * H + Math.sin(a + phase + v * 0.6) * p.amplitude * H +
            v * open * p.spread * H + (rng() - 0.5) * p.jitter * U * 0.04
          const near = 1 - Math.abs(open)
          const size = U * 0.0032 * p.dotSize * (0.65 + near * 1.1 + rng() * 0.35)
          const roll = rng()
          const pick = rng()
          if (x < -9 || x > W + 9 || y < -9 || y > H + 9) continue
          const tinted = roll < p.colorShare + noise(u * 9, v * 2 + w * 5) * 0.35 * p.colorShare
          const hues = Math.min(2, pal.colors.length)
          put(tinted ? pal.colors[Math.floor(pick * pick * hues)] : pal.fg, dot(x, y, size))
        }
      }
    }
    for (const [color, d] of batches) s.path(d.join(''), { fill: color })
  },
  overlay(env, p) {
    const { s, W, H, U, pal, seed } = env
    const rng = createRng(hashSeed(seed, 33))
    const boxColor = pal.colors[2 % pal.colors.length]
    const nodeColor = pal.colors[1 % pal.colors.length]
    const nodeInk = readableOn(nodeColor, pal.light, pal.dark)
    const placed: Rect[] = []
    for (let i = 0; i < p.boxes; i++) {
      for (let tries = 0; tries < 60; tries++) {
        const w = U * (0.16 + rng() * 0.14)
        const h = U * (0.16 + rng() * 0.16)
        const x = U * 0.06 + rng() * (W - w - U * 0.12)
        const y = U * 0.06 + rng() * (H - h - U * 0.12)
        const covered = env.text.show && Math.abs(y + h / 2 - H / 2) < h / 2 + U * 0.08 && Math.abs(x + w / 2 - W / 2) < U * 0.34
        const hits = placed.some((o) => x < o.x + o.w + 40 && o.x < x + w + 40 && y < o.y + o.h + 40 && o.y < y + h + 40)
        if (hits || (covered && tries < 50)) continue
        placed.push({ x, y, w, h })
        s.rect(x, y, w, h, { stroke: boxColor, width: U * 0.002 })
        const a = U * 0.01
        for (const [ax, ay] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
          s.rect(ax - a / 2, ay - a / 2, a, a, { fill: boxColor })
        }
        if (p.nodes) {
          const r = U * 0.0165
          const [ax, ay] = [x + w * (0.25 + rng() * 0.2), y + h * (0.55 + rng() * 0.3)]
          const [bx, by] = [x + w * (0.65 + rng() * 0.25), y + h * (0.15 + rng() * 0.3)]
          s.path(`M${ax} ${ay}L${bx} ${by}`, { stroke: nodeColor, width: U * 0.0025 })
          for (const [nx, ny, label] of [[ax, ay, '0'], [bx, by, '1']] as const) {
            s.circle(nx, ny, r, { fill: nodeColor })
            s.text(label, nx, ny + r * 0.36, { family: FONTS.sans.family, size: r * 1.1, weight: 500, fill: nodeInk, align: 'center' })
          }
        }
        break
      }
    }
    drawCard(env, { radius: 0, fill: pal.light })
  },
}
