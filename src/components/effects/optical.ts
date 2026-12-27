import { mixHex } from '../../lib/color'
import { multiply, rotate, translate } from '../../lib/geometry'
import { createRng, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { ui, type Effect } from '../../poster/types'
import { Batch, dot, mod, polyline, ramp, TAU } from './shared'

interface P {
  mode: string
  board: string; cells: number; sectors: number; warp: string; amount: number; frequency: number; coloring: string; scroll: number
  rings: number; dots: number; inner: number; reach: number; dotSize: number; growth: number; bars: number; detail: number; dotColor: string; counter: boolean
  core: number; coreStrength: number; orbit: number
  x: number; y: number; phase: number
}

const c = ui<P>()
const board = (p: P) => p.mode === 'checker'
const ring = (p: P) => p.mode === 'dotring'

export const optical: Effect<P> = {
  label: 'Optical',
  vector: true,
  defaults: {
    mode: 'checker',
    board: 'square', cells: 16, sectors: 28, warp: 'bulge', amount: 0.6, frequency: 1.5, coloring: 'two', scroll: 0,
    rings: 9, dots: 48, inner: 0.34, reach: 0.95, dotSize: 0.8, growth: 0.5, bars: 0.35, detail: 5, dotColor: 'ring', counter: true,
    core: 0.36, coreStrength: 0.85, orbit: 0,
    x: 0.5, y: 0.5, phase: 0,
  },
  layout: { style: 'none', align: 'left', position: 'bottom', size: 0.8 },
  tiles: true,
  repels: true,
  controls: [
    c.choice('mode', 'System', { checker: 'Op-art checker', dotring: 'Dot rings' }),
    c.slider('x', 'Centre across', 0, 1, 0.01),
    c.slider('y', 'Centre down', 0, 1, 0.01),
    c.choice('board', 'Board', { square: 'Square', polar: 'Radial' }, 2, board),
    c.slider('cells', 'Cells', 4, 44, 1, board),
    c.slider('sectors', 'Sectors', 4, 80, 2, (p) => board(p) && p.board === 'polar'),
    c.choice('warp', 'Warp', { none: 'None', sine: 'Sine', bulge: 'Bulge', pinch: 'Pinch', swirl: 'Swirl' }, 3, board),
    c.slider('amount', 'Warp strength', 0, 1, 0.01, (p) => board(p) && p.warp !== 'none'),
    c.slider('frequency', 'Warp frequency', 0.5, 6, 0.1, (p) => board(p) && p.warp === 'sine'),
    c.choice('coloring', 'Colours', { two: 'Two-tone', palette: 'Palette', blend: 'Blend' }, 3, board),
    c.cycle('scroll', 'Scroll', board),
    c.slider('rings', 'Rings', 1, 24, 1, ring),
    c.slider('dots', 'Dots per ring', 6, 140, 1, ring),
    c.slider('inner', 'Inner radius', 0, 0.9, 0.01, ring),
    c.slider('reach', 'Reach', 0.3, 2.5, 0.05, ring),
    c.slider('dotSize', 'Dot size', 0.1, 1.4, 0.05, ring),
    c.slider('growth', 'Growth outward', -1, 1, 0.05, ring),
    c.slider('bars', 'Visualizer level', 0, 1, 0.01, ring),
    c.slider('detail', 'Visualizer detail', 1, 16, 1, (p) => ring(p) && p.bars > 0),
    c.choice('dotColor', 'Colour by', { ring: 'Ring', angle: 'Angle', random: 'Random' }, 3, ring),
    c.cycle('orbit', 'Orbit', ring),
    c.toggle('counter', 'Alternate direction', ring),
    c.heading('Core', ring),
    c.slider('core', 'Core size', 0, 1.2, 0.01, ring),
    c.slider('coreStrength', 'Core glow', 0, 1, 0.05, ring),
    c.heading('Movement'),
    c.cycle('phase', 'Pulse'),
  ],
  motion: [
    { target: 'p:phase', curve: 'linear', amount: 1, rate: 1 },
    { target: 'p:orbit', curve: 'linear', amount: 1, rate: 1 },
  ],
  ground: (p) => (p.mode === 'checker' ? 'light' : 'dark'),
  render(env, p) {
    const { s, W, H, U, pal, seed } = env
    const [cx, cy] = [W * p.x, H * p.y]
    const batch = new Batch()

    if (p.mode === 'checker') {
      const rng = createRng(hashSeed(seed, 161))
      const [w1, w2] = [rng() * TAU, rng() * TAU]
      const turn = p.phase * TAU
      // The lens circles its resting place, returning to it at the end of the loop.
      const [lx, ly] = [cx + (Math.cos(turn) - 1) * U * 0.07, cy + Math.sin(turn) * U * 0.07]
      const lens = Math.max(U * 0.35, Math.min(W, H) * 0.62)
      const warp = ([x, y]: Pt): Pt => {
        if (p.warp === 'sine') {
          const [k, a] = [(p.frequency * TAU) / U, p.amount * U * 0.09]
          return [x + Math.sin(y * k + w1 + turn) * a, y + Math.sin(x * k + w2 - turn) * a]
        }
        if (p.warp === 'none') return [x, y]
        const [dx, dy] = [x - lx, y - ly]
        const d = Math.hypot(dx, dy)
        if (p.warp === 'swirl') {
          const a = p.amount * 2.6 * Math.exp(-((d / lens) ** 2) * 2.2)
          return [lx + dx * Math.cos(a) - dy * Math.sin(a), ly + dx * Math.sin(a) + dy * Math.cos(a)]
        }
        if (d >= lens || d < 1e-6) return [x, y]
        const t = d / lens
        // Both meet the flat board at the rim without a step.
        const power = p.warp === 'bulge' ? 1 - p.amount * 0.72 : 1 + p.amount * 1.6
        const mix = t ** power * (1 - t * t) + t * t * t
        return [lx + (dx / d) * mix * lens, ly + (dy / d) * mix * lens]
      }
      const colors = p.coloring === 'two' ? [pal.fg] : pal.colors
      const cell = (points: Pt[], i: number, j: number, t: number, size: number) => {
        const color = p.coloring === 'blend' ? ramp(pal.colors, Math.round(t * 12) / 12) : colors[mod(i * 2 + j, colors.length)]
        const mid = warp([(points[0][0] + points[points.length / 2][0]) / 2, (points[0][1] + points[points.length / 2][1]) / 2])
        if (env.tiling) {
          if (!env.blocked(...mid)) env.glyph(...env.push(...mid), size, color)
          return
        }
        let out = points.map(warp)
        if (env.repelling) {
          if (out.some((q) => env.blocked(...q))) return
          out = out.map((q) => env.push(...q))
        }
        batch.add(color, polyline(out, true))
      }
      const n = 5
      if (p.board === 'polar') {
        const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x - cx, y - cy))) * 1.15
        // An even number of sectors, or two of one colour would meet.
        const sectors = Math.round(p.sectors / 2) * 2
        const cycle = 2 * colors.length
        const move = p.scroll * cycle
        const at = (a: number, t: number): Pt => [cx + Math.cos(a) * far * t, cy + Math.sin(a) * far * t]
        const reach = (j: number) => Math.min(1, Math.max(0, j / p.cells)) ** 1.7
        for (let q = -1; q <= p.cells; q++) {
          const [t0, t1] = [reach(q + (move % 1)), reach(q + 1 + (move % 1))]
          const j = q - Math.floor(move)
          for (let i = 0; i < sectors; i++) {
            if (mod(i + j, 2) || t1 - t0 < 1e-5) continue
            const [a0, a1] = [(i / sectors) * TAU, ((i + 1) / sectors) * TAU]
            const side = (f: (k: number) => Pt) => Array.from({ length: n }, (_, k) => f(k / n))
            cell([
              ...side((k) => at(a0 + (a1 - a0) * k, t0)), ...side((k) => at(a1, t0 + (t1 - t0) * k)),
              ...side((k) => at(a1 + (a0 - a1) * k, t1)), ...side((k) => at(a0, t1 + (t0 - t1) * k)),
            ], i, j, (t0 + t1) / 2, Math.min((a1 - a0) * far * t1, (t1 - t0) * far) * 0.9)
          }
        }
      } else {
        const size = U / p.cells
        const cycle = 2 * colors.length
        const move = p.scroll * cycle
        const [part, whole] = [move % 1, Math.floor(move)]
        // Warps pull in cells from past the edge.
        const spare = 3 + Math.ceil(p.cells * 0.12)
        const [cols, rows] = [Math.ceil(W / size / 2) + spare, Math.ceil(H / size / 2) + spare]
        for (let j = -rows; j < rows; j++) {
          for (let i = -cols; i < cols; i++) {
            if (mod(i + j - whole, 2)) continue
            const [x, y] = [W / 2 + (i + part) * size, H / 2 + j * size]
            const side = (ax: number, ay: number, bx: number, by: number) =>
              Array.from({ length: n }, (_, k): Pt => [x + (ax + ((bx - ax) * k) / n) * size, y + (ay + ((by - ay) * k) / n) * size])
            cell([...side(0, 0, 1, 0), ...side(1, 0, 1, 1), ...side(1, 1, 0, 1), ...side(0, 1, 0, 0)], i - whole, j, (j + rows) / (rows * 2), size * 0.9)
          }
        }
      }
      batch.draw(s)
      return
    }

    const outer = (U / 2) * p.reach
    const core = (U / 2) * p.core
    if (core > 0 && p.coreStrength > 0) {
      const r = core * (1.6 + 0.14 * Math.sin(p.phase * TAU))
      const a = p.coreStrength
      const second = pal.colors[1] ?? pal.accent
      s.circle(cx, cy, r, {
        gradient: {
          kind: 'radial', from: [cx, cy], to: [cx + r, cy],
          stops: [[0, mixHex(pal.accent, pal.light, 0.55), a], [0.25, pal.accent, a * 0.92], [0.55, second, a * 0.45], [0.8, second, a * 0.12], [1, second, 0]],
        },
      })
    }
    const roll = createRng(hashSeed(seed, 162))
    const beat = [roll() * TAU, roll() * TAU, roll() * TAU]
    const direct = env.repelling || env.tiling
    const gap = (outer * (1 - p.inner)) / p.rings
    for (let j = 0; j < p.rings; j++) {
      const t = p.rings > 1 ? j / (p.rings - 1) : 0.5
      const spin = p.orbit * (p.counter && j % 2 ? -1 : 1) * TAU + (j % 2 ? Math.PI / p.dots : 0)
      const marks = new Batch()
      const base = outer * p.inner + gap * (j + 0.5)
      const most = Math.min(gap, (TAU * base) / p.dots) * 0.5
      const draw = () => {
        for (let i = 0; i < p.dots; i++) {
          const a = (i / p.dots) * TAU
          // Whole waves round the ring, so the last bar meets the first, travelling both ways like sound.
          const level = 0.55 * Math.sin(a * p.detail + beat[0] + t * 1.2 + p.phase * TAU) +
            0.3 * Math.sin(a * (p.detail * 2 + 1) + beat[1] - p.phase * TAU) + 0.15 * Math.sin(a * (p.detail * 3 + 2) + beat[2] + t * 2 + p.phase * TAU * 2)
          const r = base + level * p.bars * (0.25 + t) * outer * 0.3
          const size = Math.max(0.05, most * p.dotSize * (1 + p.growth * (t * 2 - 1) * 0.8) * (1 + level * p.bars * 0.7))
          const color = p.dotColor === 'ring' ? pal.colors[j % pal.colors.length]
            : p.dotColor === 'angle' ? ramp([...pal.colors, pal.colors[0]], Math.round((i / p.dots) * 16) / 16)
            : pal.colors[Math.floor((hashSeed(seed, 163, i, j) / 0x7fffffff) * pal.colors.length) % pal.colors.length]
          if (!direct) marks.add(color, dot(Math.cos(a) * r, Math.sin(a) * r, size))
          else {
            const at: Pt = [cx + Math.cos(a + spin) * r, cy + Math.sin(a + spin) * r]
            if (env.blocked(...at)) continue
            const [x, y] = env.push(...at)
            if (env.tiling) env.glyph(x, y, size * 2.2, color)
            else marks.add(color, dot(x, y, size))
          }
        }
        marks.draw(s)
      }
      if (direct) draw()
      else s.group({ matrix: multiply(translate(cx, cy), rotate((spin / TAU) * 360)) }, draw)
    }
  },
}
