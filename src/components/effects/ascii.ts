import { createRng, hashSeed } from '../../lib/random'
import type { GlyphRow } from '../../poster/surface'
import { FONTS } from '../../poster/text'
import { ui, type Effect } from '../../poster/types'
import { TONE_SOURCES } from './shared'

interface P {
  source: string; ramp: string; letters: boolean; cell: number; aspect: number; weight: number
  contrast: number; threshold: number; invert: boolean; sourceScale: number; angle: number; phase: number
  coloring: string; shuffle: number
}

const c = ui<P>()

export const ascii: Effect<P> = {
  label: 'Glyph matrix',
  vector: true,
  lottie: false,
  defaults: {
    source: 'brand', ramp: '@#%*+=-:.', letters: false, cell: 16, aspect: 0.62, weight: 500,
    contrast: 1.6, threshold: 0.05, invert: false, sourceScale: 1, angle: 60, phase: 0, coloring: 'palette', shuffle: 0,
  },
  layout: { style: 'none', position: 'bottom' },
  tiles: true,
  showsBrand: (p) => p.source === 'brand',
  controls: [
    c.choice('source', 'Picture', TONE_SOURCES, 4),
    c.slider('sourceScale', 'Picture size', 0.3, 3, 0.05),
    c.slider('angle', 'Gradient angle', 0, 360, 5, (p) => p.source === 'linear', '°'),
    c.cycle('phase', 'Drift', (p) => p.source !== 'brand'),
    c.heading('Characters'),
    c.toggle('letters', 'Spell the headline'),
    c.text('ramp', 'Characters, dark to light', (p) => !p.letters),
    c.slider('cell', 'Cell size', 8, 80),
    c.slider('aspect', 'Cell width', 0.4, 1.4, 0.02),
    c.slider('weight', 'Weight', 200, 700, 100),
    c.heading('Tone'),
    c.slider('contrast', 'Contrast', 0.3, 5, 0.1),
    c.slider('threshold', 'Threshold', 0, 1, 0.01),
    c.toggle('invert', 'Invert'),
    c.slider('shuffle', 'Scramble', 0, 1, 0.01),
    c.choice('coloring', 'Colour', { mono: 'One colour', palette: 'Palette', picture: 'Picture' }),
  ],
  motion: [
    { target: 'p:phase', curve: 'linear', amount: 1, rate: 1 },
    { target: 'p:threshold', curve: 'ease', amount: 0.55, rate: 1 },
  ],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, seed, text } = env
    const ch = p.cell * (U / 1080)
    const cw = ch * p.aspect
    const cols = Math.ceil(W / cw)
    const rows = Math.ceil(H / ch)
    const tone = env.tone({ source: p.source, contrast: p.contrast, invert: p.invert, scale: p.sourceScale, angle: p.angle, phase: p.phase })
    const word = [...text.headline.replace(/\s+/g, '')]
    const ramp = [...p.ramp]
    const rng = createRng(hashSeed(seed, 91))
    const byColor = new Map<string, Map<number, GlyphRow>>()
    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * ch
      for (let q = 0; q < cols; q++) {
        const x = (q + 0.5) * cw + (W - cols * cw) / 2
        const roll = rng()
        const swap = rng()
        const v = tone(x, y)
        if (v <= p.threshold) continue
        const t = (v - p.threshold) / (1 - p.threshold || 1)
        let color = pal.fg
        if (p.coloring === 'palette') color = pal.colors[Math.min(pal.colors.length - 1, Math.floor((1 - t) * Math.min(5, pal.colors.length)))]
        else if (p.coloring === 'picture') color = env.brandColor(x, y, p.sourceScale) ?? pal.fg
        if (env.tiling) {
          env.glyph(x, y, Math.min(cw, ch) * (0.35 + t * 0.75), color)
          continue
        }
        const set = p.letters && word.length ? word : ramp
        if (!set.length) continue
        let index = p.letters ? (r * cols + q) % set.length : Math.min(set.length - 1, Math.floor((1 - t) * set.length))
        if (swap < p.shuffle) index = Math.floor(roll * set.length)
        const char = set[index]
        // Surrogate pairs would break per-character positions.
        if (char.length > 1 || char === ' ') continue
        let lines = byColor.get(color)
        if (!lines) byColor.set(color, (lines = new Map()))
        let line = lines.get(r)
        if (!line) lines.set(r, (line = { chars: '', xs: [], y: y + ch * 0.34 }))
        line.chars += char
        line.xs.push(x)
      }
    }
    for (const [fill, lines] of byColor) {
      s.glyphs([...lines.values()], { family: FONTS.mono.family, size: ch, weight: p.weight, fill, align: 'center' })
    }
  },
}
