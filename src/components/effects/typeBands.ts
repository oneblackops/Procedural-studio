import { multiply, rotate, translate } from '../../lib/geometry'
import type { Matrix } from '../../lib/types'
import type { TextPaint } from '../../poster/surface'
import { fontOf, measure } from '../../poster/text'
import { ui, type Effect } from '../../poster/types'
import { mod, TAU } from './shared'

interface P {
  arrangement: string; phrase: string; separator: string; rows: number; size: number; leading: number; tracking: number
  angle: number; skew: number; amplitude: number; waves: number; columns: number; inner: number
  outline: string; outlineWidth: number; coloring: string; bars: boolean; alternate: boolean; stagger: number; slide: number
}

const c = ui<P>()
const is = (...ids: string[]) => (p: P) => ids.includes(p.arrangement)

export const typeBands: Effect<P> = {
  label: 'Repeating type',
  vector: true,
  defaults: {
    arrangement: 'rows', phrase: '', separator: ' — ', rows: 9, size: 1, leading: 1, tracking: -0.02,
    angle: -12, skew: 0, amplitude: 0.06, waves: 1.5, columns: 3, inner: 0.12,
    outline: 'alternate', outlineWidth: 2, coloring: 'cycle', bars: false, alternate: true, stagger: 0.3, slide: 0,
  },
  layout: { style: 'none', position: 'bottom' },
  tiles: true,
  controls: [
    c.choice('arrangement', 'Arrangement', { rows: 'Rows', rings: 'Rings', wave: 'Wave', columns: 'Columns' }),
    c.text('phrase', 'Phrase (blank uses the headline)'),
    c.text('separator', 'Separator', (p) => p.arrangement !== 'columns'),
    c.slider('rows', 'Bands', 1, 30),
    c.slider('size', 'Letter size', 0.2, 2, 0.05),
    c.slider('leading', 'Band spacing', 0.5, 2.5, 0.05),
    c.slider('tracking', 'Letter spacing', -0.1, 0.6, 0.01),
    c.slider('columns', 'Columns', 1, 8, 1, is('columns')),
    c.slider('inner', 'Centre space', 0, 0.45, 0.01, is('rings')),
    c.slider('amplitude', 'Wave height', 0, 0.25, 0.01, is('wave')),
    c.slider('waves', 'Waves', 0.25, 5, 0.25, is('wave')),
    c.slider('angle', 'Angle', -90, 90, 1, (p) => p.arrangement !== 'rings', '°'),
    c.slider('skew', 'Skew', -45, 45, 1, undefined, '°'),
    c.slider('stagger', 'Stagger', 0, 1, 0.05),
    c.cycle('slide', 'Slide'),
    c.toggle('alternate', 'Alternate direction'),
    c.heading('Letters'),
    c.choice('outline', 'Solid or outline', { solid: 'Solid', alternate: 'Alternate', all: 'Outline' }),
    c.slider('outlineWidth', 'Outline weight', 0.5, 10, 0.5, (p) => p.outline !== 'solid'),
    c.choice('coloring', 'Colour', { mono: 'One colour', cycle: 'Palette' }),
    c.toggle('bars', 'Colour bars behind', (p) => p.arrangement !== 'rings'),
  ],
  motion: [{ target: 'p:slide', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, text, tiling } = env
    const phrase = (p.phrase || text.headline).trim().replace(/\s+/g, ' ') || 'Aa'
    const font = { ...fontOf(text), tracking: p.tracking }
    const reach = Math.hypot(W, H)
    const color = (i: number) => (p.coloring === 'mono' ? pal.fg : [pal.fg, ...pal.colors][mod(i, Math.min(4, pal.colors.length + 1))])
    const paint = (i: number, size: number, align: TextPaint['align']): TextPaint => {
      const hollow = p.outline === 'all' || (p.outline === 'alternate' && mod(i, 2) === 1)
      const ink = p.bars ? pal.ground : color(i)
      return {
        family: font.family, weight: font.weight, italic: font.italic, tracking: font.tracking, size, align,
        fill: hollow ? 'none' : ink, stroke: hollow ? ink : undefined, strokeWidth: (p.outlineWidth * U) / 1080,
      }
    }
    const direction = (i: number) => (p.alternate && mod(i, 2) === 1 ? -1 : 1)

    if (p.arrangement === 'rings') {
      const band = ((U / 2) * (1.25 - p.inner)) / p.rows
      const size = band * 0.86 * p.size
      s.group({ matrix: multiply(translate(W / 2, H / 2), [1, 0, Math.tan((p.skew * Math.PI) / 180), 1, 0, 0]) }, () => {
        for (let i = 0; i < p.rows; i++) {
          const r = p.inner * U + (i + 0.5) * band * p.leading
          const unit = phrase + (tiling ? '   ' : p.separator)
          const advance = [...unit].map((_, q) => measure(unit.slice(0, q + 1), font, size) - measure(unit.slice(0, q), font, size))
          const length = advance.reduce((a, b) => a + b, 0)
          const repeats = Math.max(1, Math.round((TAU * r) / length))
          // Stretch slightly, so whole phrases close the ring.
          const fit = (TAU * r) / (repeats * length)
          const style = { ...paint(i, size, 'center'), tracking: 0 }
          let at = (direction(i) * p.slide + i * p.stagger) * length
          for (let n = 0; n < repeats; n++) {
            ;[...unit].forEach((char, q) => {
              const a = ((at + advance[q] / 2) * fit) / r
              at += advance[q]
              if (char.trim()) {
                const matrix: Matrix = multiply(rotate((a * 360) / TAU), translate(0, -r))
                s.group({ matrix }, () => s.text(char, 0, size * 0.34, style))
              } else if (tiling && q === unit.length - 2) {
                env.glyph(Math.sin(a) * r, -Math.cos(a) * r, size * 0.7, color(i + 1), (a * 360) / TAU)
              }
            })
          }
        }
      })
      return
    }

    if (p.arrangement === 'columns') {
      const cw = W / p.columns
      const size = Math.min(cw * 0.92 * (100 / measure(phrase, font, 100)), H * 0.4) * p.size
      const pitch = size * 1.05 * p.leading
      const matrix = multiply(translate(W / 2, H / 2), multiply(rotate(p.angle), multiply([1, Math.tan((p.skew * Math.PI) / 180), 0, 1, 0, 0], translate(-W / 2, -H / 2))))
      // Bands set how many rows pass before the solid and outline pattern repeats.
      const every = Math.max(2, p.rows)
      const cycle = pitch * every
      const n = Math.ceil((reach + cycle) / pitch)
      s.group({ matrix }, () => {
        for (let q = -p.columns; q < p.columns * 2; q++) {
          const shift = mod((direction(q) * p.slide + q * p.stagger) * cycle, cycle)
          const x = (q + 0.5) * cw
          if (p.bars) s.rect(q * cw, -reach, cw + 0.5, reach * 3, { fill: color(q) })
          s.group({ clip: `M${q * cw} ${-reach}H${(q + 1) * cw}V${reach * 2}H${q * cw}Z` }, () => {
            for (let i = -n; i < n; i++) {
              const y = i * pitch + shift
              const solid = mod(i, every) === 0
              const base = paint(solid ? 0 : 1, size, 'center')
              const ink = p.bars ? pal.ground : color(solid ? q + 1 : 0)
              if (tiling && solid) env.glyph(x, y - size * 0.34, size, ink)
              else s.text(phrase, x, y, { ...base, fill: base.fill === 'none' ? 'none' : ink, stroke: base.stroke && ink })
            }
          })
        }
      })
      return
    }

    const wave = p.arrangement === 'wave'
    const a = (p.angle * Math.PI) / 180
    const depth = Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a))
    const long = Math.abs(W * Math.cos(a)) + Math.abs(H * Math.sin(a))
    const pitch = (depth / p.rows) * p.leading
    const size = (depth / p.rows) * 0.98 * p.size
    const unit = phrase + (tiling ? '' : p.separator)
    const width = measure(unit, font, size) + (tiling ? size * 1.3 : 0)
    const matrix = multiply(translate(W / 2, H / 2), multiply(rotate(p.angle), [1, 0, Math.tan((p.skew * Math.PI) / 180), 1, 0, 0]))
    const half = long / 2 + depth * 0.5 * Math.abs(Math.tan((p.skew * Math.PI) / 180)) + size
    const count = Math.ceil(depth / pitch / 2) + (wave ? Math.ceil((p.amplitude * U) / pitch) : 0)
    s.group({ matrix }, () => {
      for (let i = -count; i <= count; i++) {
        const y = i * pitch
        const shift = mod((direction(i) * p.slide + i * p.stagger) * width, width)
        const style = paint(i + count, size, 'left')
        const lift = (x: number) => Math.sin((x / long) * p.waves * TAU + i * 0.25) * p.amplitude * U
        const bar = pitch * 0.92
        if (p.bars) {
          const edge = (dy: number) => Array.from({ length: 81 }, (_, q) => {
            const x = -half + (half * 2 * q) / 80
            return `${x.toFixed(1)} ${(y + dy + (wave ? lift(x) : 0)).toFixed(1)}`
          })
          s.path(`M${[...edge(-bar / 2), ...edge(bar / 2).reverse()].join('L')}Z`, { fill: color(i + count) })
        }
        // Always the same number of copies, so motion slides them instead of swapping them.
        for (let n = 0; n <= Math.ceil((half * 2) / width); n++) {
          const x = -half - width + mod(shift + half, width) + n * width
          if (!wave) {
            s.text(unit, x, y + size * 0.35, style)
            if (tiling) env.glyph(x + width - size * 0.65, y, size * 0.75, p.bars ? pal.ground : color(i + count + 1))
            continue
          }
          const chars = [...unit]
          chars.forEach((char, q) => {
            if (!char.trim()) return
            const cx = x + measure(unit.slice(0, q), font, size) + measure(char, font, size) / 2
            const slope = (Math.atan((lift(cx + 1) - lift(cx - 1)) / 2) * 360) / TAU
            s.group({ matrix: multiply(translate(cx, y + lift(cx)), rotate(slope)) }, () => s.text(char, 0, size * 0.35, { ...style, align: 'center', tracking: 0 }))
          })
          const gx = x + width - size * 0.65
          if (tiling) env.glyph(gx, y + lift(gx), size * 0.75, p.bars ? pal.ground : color(i + count + 1))
        }
      }
    })
  },
}
