import { multiply, rotate, translate } from '../../lib/geometry'
import { createNoise, createRng, fbm, hashSeed, shuffled } from '../../lib/random'
import { silhouettePath } from '../../poster/sampler'
import { ui, type Effect, type RenderEnv } from '../../poster/types'
import { BAYER } from './particles'
import { dot, TAU, TONE_SOURCES } from './shared'

interface P {
  style: string
  shape: string; rows: number; cols: number; gap: number; jitter: number; halves: number; scramble: number
  source: string; screen: string; pitch: number; contrast: number; sourceScale: number; invert: boolean; multicolor: boolean; twoTone: boolean; phase: number
  direction: string; angle: number; bend: number; stripes: number; thickness: number; amplitude: number; wavelength: number
  fray: number; bristles: number; colors: number; gutter: number; gutterX: number; wave: number
}

const c = ui<P>()
const collage = (p: P) => p.style === 'collage'
const stripes = (p: P) => p.style === 'stripes'

/** Outline of one collage window. `half` keeps only the top (1) or bottom (2). */
function windowPath(env: RenderEnv, shape: string, x: number, y: number, r: number, half: number): string {
  if (shape === 'circles') {
    const arc = `A${r} ${r} 0 0 1`
    if (half === 1) return `M${x - r} ${y}${arc} ${x + r} ${y}Z`
    if (half === 2) return `M${x + r} ${y}${arc} ${x - r} ${y}Z`
    return `M${x - r} ${y}${arc} ${x + r} ${y}${arc} ${x - r} ${y}Z`
  }
  if (shape === 'brand' && env.asset) {
    const k = (r * 2) / Math.max(env.asset.width, env.asset.height)
    return silhouettePath(env.asset, multiply(translate(x, y), multiply(rotate(env.brand.rotate), [k, 0, 0, k, 0, 0])))
  }
  if (shape === 'hexagons') {
    return `M${Array.from({ length: 6 }, (_, i) => `${x + Math.sin((i * TAU) / 6) * r} ${y - Math.cos((i * TAU) / 6) * r}`).join('L')}Z`
  }
  const top = half === 2 ? y : y - r
  const bottom = half === 1 ? y : y + r
  if (shape === 'pills') {
    const w = r * 0.56
    const q = Math.min(w, (bottom - top) / 2)
    const arc = `A${q} ${q} 0 0 1`
    return `M${x - w} ${top + q}${arc} ${x - w + q} ${top}H${x + w - q}${arc} ${x + w} ${top + q}V${bottom - q}${arc} ${x + w - q} ${bottom}H${x - w + q}${arc} ${x - w} ${bottom - q}Z`
  }
  return `M${x - r} ${top}H${x + r}V${bottom}H${x - r}Z`
}

function drawCollage(env: RenderEnv, p: P) {
  const { s, W, H, U, pal, seed, textRect, text } = env
  const m = U * 0.08
  let top = m
  let bottom = H - m
  if (textRect && text.style === 'free' && text.position === 'top') top = Math.min(H * 0.5, textRect.y + textRect.h + m * 0.6)
  if (textRect && text.style === 'free' && text.position === 'bottom') bottom = Math.max(H * 0.5, textRect.y - m * 0.6)
  const shape = env.tiling ? 'brand' : p.shape
  const hex = shape === 'hexagons'
  // Pills are slim, so their columns sit closer.
  const wide = shape === 'pills' ? 0.6 : 1
  // Hexagons nest: rows overlap by a quarter and alternate rows shift sideways.
  const cell = Math.min((W - m * 2) / ((p.cols + (hex ? 0.5 : 0)) * wide), (bottom - top) / (hex ? p.rows * 0.866 + 0.29 : p.rows))
  const rise = hex ? cell * 0.866 : cell
  const area = { w: cell * wide * (p.cols + (hex ? 0.5 : 0)), h: rise * (p.rows - 1) + cell }
  const [x0, y0] = [(W - area.w) / 2, top + (bottom - top - area.h) / 2]
  const tone = env.tone({ source: p.source, contrast: p.contrast, invert: p.invert, scale: p.sourceScale, phase: p.phase })
  const rng = createRng(hashSeed(seed, 52))
  const pitch = p.pitch * (U / 1080)
  const colors = p.multicolor ? pal.colors : [pal.accent]

  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const cx = x0 + (col + 0.5 + (hex && row % 2 ? 0.5 : 0)) * cell * wide
      const cy = y0 + row * rise + cell / 2
      const R = (cell / 2) * (hex ? 1.155 : 1) * (1 - p.gap) * (1 - rng() * p.jitter * 0.7)
      const roll = rng()
      const pick = Math.floor(rng() * colors.length)
      const [ox, oy] = [(rng() - 0.5) * p.scramble * area.w, (rng() - 0.5) * p.scramble * area.h]
      if (R < pitch) continue
      const clip = windowPath(env, shape, cx, cy, R, roll < p.halves / 2 ? 1 : roll < p.halves ? 2 : 0)
      const d: string[] = []
      if (p.screen === 'bayer') {
        const size = pitch * 0.6
        for (let gy = Math.floor((cy - R) / size); gy * size < cy + R; gy++) {
          // Neighbouring pixels join into runs, which avoids hairline seams.
          let run: number | null = null
          const last = Math.ceil((cx + R) / size)
          for (let gx = Math.floor((cx - R) / size); gx <= last; gx++) {
            const on = gx < last && tone((gx + 0.5) * size + ox, (gy + 0.5) * size + oy) > BAYER[(gy & 7) * 8 + (gx & 7)]
            if (on && run === null) run = gx
            else if (!on && run !== null) {
              const w = ((gx - run) * size).toFixed(2)
              d.push(`M${(run * size).toFixed(2)} ${(gy * size).toFixed(2)}h${w}v${(size * 1.02).toFixed(2)}h-${w}z`)
              run = null
            }
          }
        }
      } else {
        // A 45° screen shared by every window, like one print seen through holes.
        const step = pitch * Math.SQRT1_2
        for (let gy = Math.floor((cy - R) / step); gy * step < cy + R + pitch; gy++) {
          for (let gx = Math.floor((cx - R) / step); gx * step < cx + R + pitch; gx++) {
            if ((gx + gy) & 1) continue
            const [x, y] = [gx * step, gy * step]
            const r = Math.sqrt(tone(x + ox, y + oy)) * pitch * 0.72
            if (r >= pitch * 0.08) d.push(dot(x, y, r))
          }
        }
      }
      const ink = colors[pick]
      const paper = pal.colors.find((x) => x !== ink) ?? pal.fg
      s.group({ clip }, () => {
        if (p.twoTone) s.rect(cx - R, cy - R, R * 2, R * 2, { fill: paper })
        if (d.length) s.path(d.join(''), { fill: ink })
      })
    }
  }
}

function drawStripes(env: RenderEnv, p: P) {
  const { s, U, pal, seed } = env
  const noise = createNoise(hashSeed(seed, 55))
  const rng = createRng(hashSeed(seed, 56))
  const dark = pal.ground === pal.dark ? pal.light : pal.dark
  // Neutral second: colour, neutral, colour... reads as a printed pattern.
  const inks = [pal.colors[pal.colors.length > 1 && pal.colors[0] === pal.ground ? 1 : 0], dark, ...shuffled(pal.colors.slice(1), rng)]
    .slice(0, p.colors)
  const turn = p.direction === 'vertical' ? 90 : p.direction === 'diagonal' ? p.angle : 0
  const a = (turn * Math.PI) / 180
  // Along and across the stripes, big enough to cover the page at this angle.
  const L = Math.abs(env.W * Math.cos(a)) + Math.abs(env.H * Math.sin(a))
  const D = Math.abs(env.W * Math.sin(a)) + Math.abs(env.H * Math.cos(a))
  const bend = p.direction === 'curved' ? p.bend : 0
  const pitch = D / p.stripes
  const half = (pitch * p.thickness) / 2
  const k = TAU / (p.wavelength * U)
  const start = rng() * TAU
  const rough = p.fray * U * 0.016
  const step = U / 420
  const gutter = p.gutter * L
  const gx = p.gutterX * L
  const spans: [number, number][] = gutter > 0 ? [[-20, gx - gutter / 2], [gx + gutter / 2, L + 20]] : [[-20, L + 20]]
  const extra = Math.ceil((Math.abs(bend) * D) / pitch)

  const draw = () => {
    for (let i = -1 - (bend > 0 ? extra : 0); i <= p.stripes + (bend < 0 ? extra : 0); i++) {
      const color = inks[((i % inks.length) + inks.length) % inks.length]
      const drift = rng() * 0.5
      const centre = (x: number) =>
        (i + 0.5) * pitch + Math.sin(x * k + start + drift + p.wave * TAU) * p.amplitude * U + bend * D * (((x / L) * 2 - 1) ** 2)
      spans.forEach(([from, to], side) => {
        if (to <= from) return
        const lane = i * 13.7 + side * 91
        const upper: string[] = []
        const lower: string[] = []
        const edge = (x: number, lift: number) =>
          fbm(noise, x * 0.008, lane + lift, 2) * half * 0.3 +
          // Mostly smooth, tearing in short bursts where the brush ran dry.
          fbm(noise, x * 0.05, lane + lift + 40, 4) * rough * (0.15 + Math.max(0, noise(x * 0.012, lane + lift + 70)) * 0.9)
        const n = Math.max(2, Math.ceil((to - from) / step))
        for (let j = 0; j <= n; j++) {
          const x = from + ((to - from) * j) / n
          upper.push(`${x.toFixed(1)} ${(centre(x) - half + edge(x, 0)).toFixed(1)}`)
          lower.push(`${x.toFixed(1)} ${(centre(x) + half + edge(x, 7)).toFixed(1)}`)
        }
        // Torn ends, visible at the gutter.
        const torn = (x: number, inward: number) => {
          const pts: string[] = []
          const teeth = Math.max(4, Math.round(half / 3))
          for (let j = 1; j < teeth; j++) {
            const y = centre(x) - half + (half * 2 * j) / teeth
            pts.push(`${(x + inward * Math.abs(noise(j * 1.7, lane + x)) * rough * 2.4).toFixed(1)} ${y.toFixed(1)}`)
          }
          return pts
        }
        s.path(`M${[...upper, ...torn(to, -1), ...lower.reverse(), ...torn(from, 1).reverse()].join('L')}Z`, { fill: color })

        // Dry-brush: thin slivers where bristles missed, and strays outside the edge.
        const slivers = Math.round(((to - from) / U) * 16 * p.bristles)
        const gaps: string[] = []
        const strays: string[] = []
        for (let j = 0; j < slivers; j++) {
          const len = U * (0.04 + rng() * 0.12)
          const x1 = from + rng() * Math.max(0, to - from - len)
          const outside = rng() < 0.18
          const v = outside ? (rng() < 0.5 ? -1 : 1) * (1.12 + rng() * 0.12) : (rng() * 2 - 1) * 0.72
          const thick = U * (0.0012 + rng() * 0.0022)
          const upperEdge: string[] = []
          const lowerEdge: string[] = []
          for (let q = 0; q <= 16; q++) {
            const t = q / 16
            const x = x1 + len * t
            const y = centre(x) + v * half + noise(x * 0.03, lane + j) * 2
            const w = thick * Math.sin(t * Math.PI) * (1 + noise(x * 0.2, j) * 0.6)
            upperEdge.push(`${x.toFixed(1)} ${(y - w).toFixed(1)}`)
            lowerEdge.unshift(`${x.toFixed(1)} ${(y + w).toFixed(1)}`)
          }
          ;(outside ? strays : gaps).push(`M${[...upperEdge, ...lowerEdge].join('L')}Z`)
        }
        if (gaps.length) s.path(gaps.join(''), { fill: pal.ground })
        if (strays.length) s.path(strays.join(''), { fill: color })
      })
    }
  }
  s.group({ matrix: multiply(translate(env.W / 2, env.H / 2), multiply(rotate(turn), translate(-L / 2, -D / 2))) }, draw)
}

export const halftone: Effect<P> = {
  label: 'Collage & stripes',
  vector: true,
  defaults: {
    style: 'collage', shape: 'circles', rows: 4, cols: 4, gap: 0, jitter: 0, halves: 0.35, scramble: 0,
    source: 'noise', screen: 'dots', pitch: 9, contrast: 2.2, sourceScale: 1, invert: false, multicolor: false, twoTone: false, phase: 0,
    direction: 'horizontal', angle: 35, bend: 0.25, stripes: 12, thickness: 0.55, amplitude: 0.014, wavelength: 0.36,
    fray: 0.5, bristles: 0.6, colors: 2, gutter: 0.05, gutterX: 0.62, wave: 0,
  },
  layout: { style: 'free', align: 'left', position: 'bottom', size: 0.75 },
  tiles: true,
  showsBrand: (p) => collage(p) && (p.source === 'brand' || p.shape === 'brand'),
  controls: [
    c.choice('style', 'Style', { collage: 'Mask collage', stripes: 'Brush stripes' }),
    c.choice('shape', 'Window shape', { circles: 'Circles', squares: 'Squares', pills: 'Pills', hexagons: 'Hexagons', brand: 'Brand' }, 3, collage),
    c.slider('rows', 'Rows', 1, 12, 1, collage),
    c.slider('cols', 'Columns', 1, 12, 1, collage),
    c.slider('gap', 'Gap', 0, 0.6, 0.01, collage),
    c.slider('jitter', 'Size jitter', 0, 1, 0.05, collage),
    c.slider('halves', 'Half shapes', 0, 1, 0.05, (p) => collage(p) && !['hexagons', 'brand'].includes(p.shape)),
    c.slider('scramble', 'Shuffle crops', 0, 1, 0.05, collage),
    c.heading('Print', collage),
    c.choice('source', 'Picture', TONE_SOURCES, 4, collage),
    c.choice('screen', 'Screen', { dots: 'Dots', bayer: 'Dither' }, 2, collage),
    c.slider('pitch', 'Dot size', 5, 40, 0.5, collage),
    c.slider('contrast', 'Contrast', 0.5, 6, 0.1, collage),
    c.slider('sourceScale', 'Picture size', 0.3, 4, 0.1, collage),
    c.cycle('phase', 'Texture drift', (p) => collage(p) && p.source !== 'brand'),
    c.toggle('invert', 'Invert', collage),
    c.toggle('twoTone', 'Second ink behind', collage),
    c.toggle('multicolor', 'Use every palette colour', collage),
    c.choice('direction', 'Direction', { horizontal: 'Horizontal', vertical: 'Vertical', diagonal: 'Diagonal', curved: 'Curved' }, 2, stripes),
    c.slider('angle', 'Angle', -85, 85, 1, (p) => stripes(p) && p.direction === 'diagonal', '°'),
    c.slider('bend', 'Curve', -1, 1, 0.05, (p) => stripes(p) && p.direction === 'curved'),
    c.slider('stripes', 'Stripes', 3, 30, 1, stripes),
    c.slider('thickness', 'Thickness', 0.1, 1, 0.01, stripes),
    c.slider('amplitude', 'Wave height', 0, 0.1, 0.002, stripes),
    c.slider('wavelength', 'Wave length', 0.1, 1.5, 0.01, stripes),
    c.cycle('wave', 'Wave position', stripes),
    c.slider('fray', 'Dry-brush edges', 0, 2, 0.05, stripes),
    c.slider('bristles', 'Bristle marks', 0, 2, 0.05, stripes),
    c.slider('colors', 'Stripe colours', 1, 6, 1, stripes),
    c.slider('gutter', 'Gutter', 0, 0.3, 0.01, stripes),
    c.slider('gutterX', 'Gutter position', 0, 1, 0.01, (p) => stripes(p) && p.gutter > 0),
  ],
  motion: [
    { target: 'p:phase', curve: 'linear', amount: 1, rate: 1 },
    { target: 'p:wave', curve: 'linear', amount: 1, rate: 1 },
  ],
  ground: (p) => (stripes(p) ? 'accent' : 'dark'),
  render(env, p) {
    if (stripes(p)) drawStripes(env, p)
    else drawCollage(env, p)
  },
}
