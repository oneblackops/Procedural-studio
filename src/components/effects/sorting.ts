import { hexChannels, luminance, mixHex } from '../../lib/color'
import { createNoise, createRng, hashSeed } from '../../lib/random'
import { FONTS } from '../../poster/text'
import { ui, type Effect } from '../../poster/types'

interface P {
  direction: string; bars: number; width: number; corner: number; source: string; sourceScale: number; detail: number
  key: string; algorithm: string; progress: number; reverse: boolean; heights: number; anchor: string
  glitch: number; slices: number; scan: boolean; label: boolean
}

const c = ui<P>()

function hue(hex: string) {
  const [r, g, b] = hexChannels(hex)
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
  if (max === min) return 0
  const h = max === r ? (g - b) / (max - min) : max === g ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min)
  return ((h + 6) % 6) / 6
}

/** Every exchange an algorithm makes, so any moment of the sort can be shown directly. */
function exchanges(values: number[], algorithm: string): [number, number][] {
  const v = [...values]
  const out: [number, number][] = []
  const swap = (i: number, j: number) => {
    if (i === j) return
    ;[v[i], v[j]] = [v[j], v[i]]
    out.push([i, j])
  }
  if (algorithm === 'bubble') {
    for (let end = v.length - 1; end > 0; end--) for (let i = 0; i < end; i++) if (v[i] > v[i + 1]) swap(i, i + 1)
  } else if (algorithm === 'selection') {
    for (let i = 0; i < v.length; i++) {
      let low = i
      for (let j = i + 1; j < v.length; j++) if (v[j] < v[low]) low = j
      swap(i, low)
    }
  } else {
    const quick = (lo: number, hi: number) => {
      if (lo >= hi) return
      let at = lo
      for (let i = lo; i < hi; i++) if (v[i] < v[hi]) swap(i, at++)
      swap(at, hi)
      quick(lo, at - 1)
      quick(at + 1, hi)
    }
    quick(0, v.length - 1)
  }
  return out
}

export const sorting: Effect<P> = {
  label: 'Sorting bars',
  vector: true,
  defaults: {
    direction: 'vertical', bars: 48, width: 0.86, corner: 0, source: 'palette', sourceScale: 1, detail: 60,
    key: 'height', algorithm: 'quick', progress: 0.55, reverse: false, heights: 0.85, anchor: 'end',
    glitch: 0.15, slices: 6, scan: true, label: true,
  },
  layout: { style: 'free', align: 'left', position: 'top', size: 0.8 },
  showsBrand: (p) => p.source === 'brand',
  controls: [
    c.choice('direction', 'Direction', { vertical: 'Vertical', horizontal: 'Horizontal' }),
    c.choice('source', 'Bars from', { palette: 'Palette', brand: 'Brand picture' }),
    c.slider('bars', 'Bars', 6, 160),
    c.slider('width', 'Bar width', 0.1, 1, 0.01),
    c.slider('corner', 'Rounded ends', 0, 1, 0.05, (p) => p.source === 'palette'),
    c.slider('sourceScale', 'Picture size', 0.3, 3, 0.05, (p) => p.source === 'brand'),
    c.slider('detail', 'Picture detail', 12, 140, 1, (p) => p.source === 'brand'),
    c.slider('heights', 'Height variation', 0, 1, 0.05, (p) => p.source === 'palette'),
    c.choice('anchor', 'Grow from', { start: 'Start', middle: 'Middle', end: 'End' }, 3, (p) => p.source === 'palette'),
    c.heading('Sort'),
    c.slider('progress', 'Progress', 0, 1, 0.005),
    c.choice('key', 'Sort by', { height: 'Height', brightness: 'Brightness', hue: 'Hue', position: 'Position' }, 2),
    c.choice('algorithm', 'Method', { quick: 'Quick', bubble: 'Bubble', selection: 'Selection' }),
    c.toggle('reverse', 'Reverse order'),
    c.heading('Scan'),
    c.toggle('scan', 'Scan line'),
    c.toggle('label', 'Step counter', (p) => p.scan),
    c.slider('glitch', 'Glitch offset', 0, 1, 0.01),
    c.slider('slices', 'Glitch slices', 1, 24, 1, (p) => p.glitch > 0),
  ],
  motion: [{ target: 'p:progress', curve: 'ease', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, U, pal, seed, asset, textRect, text } = env
    const flat = p.direction === 'horizontal'
    // Work along (length) and across (width) the bars, then map to the page.
    const [across, along] = flat ? [env.H, env.W] : [env.W, env.H]
    const rng = createRng(hashSeed(seed, 111))
    const noise = createNoise(hashSeed(seed, 112))
    const picture = p.source === 'brand' && asset !== null
    const n = p.bars
    const cell = across / n

    const bars = Array.from({ length: n }, (_, i) => {
      const roll = rng()
      const height = 1 - p.heights * (1 - Math.min(1, Math.max(0.04, 0.5 + noise(i * 0.22, 1) * 0.35 + (roll - 0.5) * 0.7)))
      const t = rng() * (pal.colors.length - 1)
      const color = pal.colors.length > 1 ? mixHex(pal.colors[Math.floor(t)], pal.colors[Math.floor(t) + 1], t % 1) : pal.colors[0]
      let cells: (string | null)[] = []
      let light = luminance(color)
      let tint = hue(color)
      if (picture) {
        cells = Array.from({ length: p.detail }, (_, k) => {
          const [a, b] = [(i + 0.5) * cell, ((k + 0.5) / p.detail) * along]
          return flat ? env.brandColor(b, a, p.sourceScale) : env.brandColor(a, b, p.sourceScale)
        })
        const solid = cells.filter((x) => x !== null)
        light = solid.length ? solid.reduce((sum, x) => sum + luminance(x), 0) / solid.length : 2
        tint = solid.length ? hue(solid[Math.floor(solid.length / 2)]) : 2
      }
      const filled = picture ? cells.filter((x) => x !== null).length / p.detail : height
      const key = p.key === 'height' ? filled : p.key === 'brightness' ? light : p.key === 'hue' ? tint : i / n
      // A trace of the index settles ties the same way every time.
      return { color, height, cells, key: (p.reverse ? -key : key) + i * 1e-6 }
    })
    // A picture starts shuffled, so sorting by position brings it back together.
    const start = bars.map((bar, i) => ({ bar, r: p.key === 'position' ? hashSeed(seed, 113, i) : i })).sort((a, b) => a.r - b.r).map((x) => x.bar)
    const steps = exchanges(start.map((b) => b.key), p.algorithm)
    const done = Math.round(p.progress * steps.length)
    for (const [i, j] of steps.slice(0, done)) [start[i], start[j]] = [start[j], start[i]]
    const active = done > 0 && done < steps.length ? steps[done] : null
    const target = [...start].sort((a, b) => a.key - b.key)

    let [from, to] = [0, along]
    if (textRect && !flat && text.style === 'free') {
      if (text.position === 'top') from = Math.min(along * 0.6, textRect.y + textRect.h + U * 0.05)
      else if (text.position === 'bottom') to = Math.max(along * 0.4, textRect.y - U * 0.05)
    }
    const room = to - from
    const rect = (a: number, b: number, w: number, l: number, fill: string, radius = 0) => {
      if (flat) s.rect(b, a, l, w, { fill }, radius)
      else s.rect(a, b, w, l, { fill }, radius)
    }
    start.forEach((bar, i) => {
      const w = cell * p.width
      const a = i * cell + (cell - w) / 2
      // Only strips that are still out of place are disturbed.
      const slip = bar === target[i] ? 0 : (hashSeed(seed, 114, bars.indexOf(bar)) / 0x7fffffff - 0.5) * p.glitch * room * 0.5
      if (picture) {
        const l = along / p.detail
        for (let k = 0; k < p.detail;) {
          const color = bar.cells[k]
          let end = k + 1
          while (end < p.detail && bar.cells[end] === color) end++
          if (color) rect(a, k * l + slip, w, (end - k) * l + 0.4, color)
          k = end
        }
        return
      }
      const l = room * bar.height
      const b = from + (p.anchor === 'start' ? 0 : p.anchor === 'middle' ? (room - l) / 2 : room - l)
      if (!slip) return rect(a, b, w, l, bar.color, (w / 2) * p.corner)
      for (let k = 0; k < p.slices; k++) {
        const odd = noise(k * 3.1, i * 0.15) > 0.1
        rect(a + (odd ? slip * 0.12 : 0), b + (l * k) / p.slices, w, l / p.slices + 0.4, bar.color)
      }
    })
    if (!p.scan || !active) return
    const mark = pal.fg
    for (const i of active) rect(i * cell, from, Math.max(2, cell * 0.12), room, mark)
    if (p.label && !env.hidden) {
      const size = U * 0.022
      const at = Math.min(across - size * 8, Math.max(size, active[1] * cell + cell * 0.5))
      const [x, y] = flat ? [along - size * 8.5, at] : [at, from + size * 1.2]
      const value = `${String(done).padStart(4, '0')}/${String(steps.length).padStart(4, '0')}`
      s.rect(x, y - size * 1.1, size * 6.4, size * 1.6, { fill: mark })
      s.text(value, x + size * 0.45, y + size * 0.05, { family: FONTS.mono.family, size, weight: 500, fill: pal.ground, align: 'left' })
    }
  },
}
