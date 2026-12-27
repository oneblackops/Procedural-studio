import { mixHex } from '../../lib/color'
import { createRng, hashSeed, noise2 } from '../../lib/random'
import { ui, type Effect } from '../../poster/types'
import { diamond, plus, TAU } from './shared'

interface P {
  formation: string; tile: number; density: number; shape: string; inset: number; corner: number; glow: boolean; outline: boolean
  grid: number; connectors: boolean; pulse: number; twinkle: number
}
interface Tile { c: number; r: number; color: string; size: number; ghost?: boolean }

const c = ui<P>()

export const mosaic: Effect<P> = {
  label: 'Tile mosaic',
  vector: true,
  defaults: {
    formation: 'histogram', tile: 36, density: 0.55, shape: 'square', inset: 0.12, corner: 0, glow: false, outline: false,
    grid: 0.06, connectors: true, pulse: 0, twinkle: 0,
  },
  layout: { style: 'free', align: 'left', position: 'top', size: 0.9 },
  tiles: true,
  repels: true,
  showsBrand: (p) => p.shape === 'brand',
  controls: [
    c.choice('formation', 'Formation', { emblem: 'Emblem', histogram: 'Histogram', sweep: 'Sweep', edge: 'Edge frame', scatter: 'Scatter' }, 3),
    c.slider('tile', 'Tile size', 14, 180, 2),
    c.slider('density', 'Density', 0.05, 1, 0.05),
    c.heading('Tiles'),
    c.choice('shape', 'Tile shape', { square: 'Square', circle: 'Circle', diamond: 'Diamond', plus: 'Plus', brand: 'Brand' }, 3),
    c.slider('inset', 'Gap between tiles', 0, 0.7, 0.01),
    c.slider('corner', 'Corner radius', 0, 0.5, 0.01, (p) => p.shape === 'square'),
    c.toggle('glow', 'Glow'),
    c.toggle('outline', 'Outline only', (p) => p.shape !== 'brand'),
    c.slider('pulse', 'Size variation', 0, 1, 0.05),
    c.cycle('twinkle', 'Twinkle phase', (p) => p.pulse > 0),
    c.heading('Wireframe'),
    c.toggle('connectors', 'Connector lines'),
    c.slider('grid', 'Grid strength', 0, 0.5, 0.01),
  ],
  motion: [
    { target: 'p:twinkle', curve: 'linear', amount: 1, rate: 1 },
    { target: 'p:pulse', curve: 'ease', amount: 0.7, rate: 1 },
  ],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal, seed, textRect } = env
    const cell = p.tile * (U / 1080)
    // Odd counts keep one tile exactly on the page centre.
    const halfC = Math.ceil(W / cell / 2)
    const halfR = Math.ceil(H / cell / 2)
    const px = (x: number) => W / 2 + x * cell
    const py = (y: number) => H / 2 + y * cell
    const rng = createRng(hashSeed(seed, 71))
    const { colors } = pal
    const any = () => colors[Math.floor(rng() * colors.length)]
    const tiles: Tile[] = []
    const lines: { d: string; color: string }[] = []
    const inText = (x: number, y: number) => {
      if (!textRect) return false
      const pad = cell / 2 + U * 0.03
      return px(x) > textRect.x - pad && px(x) < textRect.x + textRect.w + pad && py(y) > textRect.y - pad && py(y) < textRect.y + textRect.h + pad
    }

    if (p.grid > 0) {
      let d = ''
      for (let x = -halfC; x <= halfC + 1; x++) d += `M${px(x - 0.5)} 0V${H}`
      for (let y = -halfR; y <= halfR + 1; y++) d += `M0 ${py(y - 0.5)}H${W}`
      s.path(d, { stroke: mixHex(pal.ground, pal.fg, p.grid), width: U * 0.001 })
    }

    if (p.formation === 'emblem') {
      // Centre on whatever the text leaves free, or the symmetry would be cut.
      let top = 0
      let bottom = H
      if (textRect) {
        if (textRect.y + textRect.h / 2 < H * 0.45) top = textRect.y + textRect.h
        else if (textRect.y + textRect.h / 2 > H * 0.55) bottom = textRect.y
      }
      const mid = Math.round(((top + bottom) / 2 - H / 2) / cell)
      const room = Math.min(U * 0.4, (bottom - top) / 2 - U * 0.05)
      const reach = Math.max(2, Math.min(14, Math.floor(room / cell) - 1))
      for (let a = 0; a <= reach; a++) {
        for (let b = 0; b <= a; b++) {
          const far = Math.hypot(a, b) / reach
          const roll = rng()
          const on = a + b === 0 || (far <= 1.15 && roll < p.density * (1.35 - far * 0.8))
          const ghost = !on && far <= 1.15 && rng() < 0.35
          if (!on && !ghost) continue
          const size = far > 0.75 && rng() < 0.5 ? 0.6 : 1
          // Mirror across both axes and the diagonal for eightfold symmetry.
          const spots = [[a, b], [b, a]].flatMap(([x, y]) => [[x, y], [-x, y], [x, -y], [-x, -y]])
          for (const key of new Set(spots.map(([x, y]) => `${x + 0},${y + 0}`))) {
            const [x, y] = key.split(',').map(Number)
            tiles.push({ c: x, r: y + mid, color: colors[(a + b * 2) % colors.length], size, ghost })
          }
        }
      }
      if (p.connectors) {
        const n = reach + 1
        const color = colors[1 % colors.length]
        for (const [x, y] of [[n, n], [-n, n], [n, -n], [-n, -n], [n, 0], [-n, 0], [0, n], [0, -n]]) {
          lines.push({ d: `M${px(0)} ${py(mid)}L${px(x)} ${py(y + mid)}`, color })
          tiles.push({ c: x, r: y + mid, color, size: 0.6 })
        }
      }
    } else if (p.formation === 'histogram') {
      const floor = Math.floor((H / 2 + cell / 2) / cell)
      const ceiling = textRect && textRect.y < H / 2 ? (textRect.y + textRect.h + U * 0.05 - H / 2) / cell : -halfR * 0.8
      const rise = Math.max(2, floor - ceiling)
      for (let x = -halfC; x <= halfC; x++) {
        const t = (x + halfC) / (halfC * 2 || 1)
        const wave = noise2(x * 0.35, 3, hashSeed(seed, 72)) * 0.16
        const height = Math.max(1, Math.round(rise * Math.min(1, Math.max(0.04, 0.06 + t * 0.85 + wave))))
        for (let k = 0; k < height; k++) {
          // The crest is solid; tiles thin out further down.
          if (k >= 3 && rng() > p.density * (1.1 - (k / height) * 0.6)) continue
          tiles.push({ c: x, r: floor - height + k + 1, color: k < 4 ? colors[k % colors.length] : any(), size: k < 3 || rng() < 0.6 ? 1 : 0.6 })
        }
        if (p.connectors && rng() < 0.6) {
          const top = py(floor - height + 0.5)
          lines.push({ d: `M${px(x - 0.5)} ${top}V${top + cell * (1 + Math.floor(rng() * 4))}`, color: any() })
        }
      }
    } else if (p.formation === 'sweep' || p.formation === 'edge') {
      const slope = H / W
      for (let y = -halfR; y <= halfR; y++) {
        for (let x = -halfC; x <= halfC; x++) {
          const [u, v] = [x / halfC, y / halfR]
          const ragged = noise2(x * 0.3, y * 0.3, hashSeed(seed, 73)) * 0.28
          // Distance from the diagonal, or from the nearest edge.
          const off = p.formation === 'sweep' ? Math.abs(u + v + Math.sin(u * 3) * 0.25) + ragged : (1 - Math.max(Math.abs(u), Math.abs(v))) * 1.6 + ragged
          const chance = p.density * 1.7 * (1 - off / (0.35 + p.density * 0.7))
          if (rng() >= chance) continue
          const band = Math.floor(((p.formation === 'sweep' ? u - v : Math.atan2(v, u)) + 4) * 2.2)
          tiles.push({ c: x, r: y, color: rng() < 0.7 ? colors[band % colors.length] : any(), size: chance > 0.6 ? 1 : 0.6 })
        }
      }
      if (p.connectors) {
        for (let i = 0; i < 6; i++) {
          if (p.formation === 'sweep') {
            const k = (rng() - 0.5) * W * 0.8
            lines.push({ d: `M${k} ${H}L${k + W} ${H - W * slope}`, color: any() })
          } else {
            const e = cell * (Math.floor(rng() * 5) + 1.5)
            lines.push({ d: `M${px(-halfC) + e} ${py(-halfR) + e}H${px(halfC) - e}V${py(halfR) - e}H${px(-halfC) + e}Z`, color: any() })
          }
        }
      }
    } else {
      const walks = Math.max(1, Math.round(p.density * 16 * ((W * H) / (U * U)) * Math.min(2, 50 / p.tile + 0.3)))
      const used = new Set<string>()
      const starts: [number, number][] = []
      let previous: Tile | null = null
      for (let w = 0; w < walks; w++) {
        // Best of several tries, furthest from existing chains, spreads them evenly.
        let x = 0
        let y = 0
        let best = -1
        for (let k = 0; k < 8; k++) {
          const [a, b] = [Math.round((rng() * 2 - 1) * halfC), Math.round((rng() * 2 - 1) * halfR)]
          if (inText(a, b)) continue
          const gap = starts.reduce((m, [q, r]) => Math.min(m, Math.hypot(q - a, r - b)), Infinity)
          if (gap > best) [x, y, best] = [a, b, gap]
        }
        starts.push([x, y])
        const dir = rng() < 0.5 ? -1 : 1
        const length = 3 + Math.floor(rng() * 6)
        let first: Tile | null = null
        for (let k = 0; k < length; k++) {
          const key = `${x},${y}`
          if (!used.has(key) && !inText(x, y) && Math.abs(x) <= halfC && Math.abs(y) <= halfR) {
            used.add(key)
            const tile = { c: x, r: y, color: any(), size: k === 0 || k === length - 1 ? 0.55 : 1 }
            tiles.push(tile)
            first ??= tile
          }
          // Diagonal steps make corner-to-corner chains; the odd turn keeps them loose.
          x += rng() < 0.8 ? dir : -dir
          y += rng() < 0.75 ? 1 : -1
        }
        if (first) {
          if (p.connectors && previous) {
            lines.push({
              d: `M${px(previous.c)} ${py(previous.r)}L${px(first.c)} ${py(first.r)}M${px(previous.c)} ${py(previous.r)}H${px(first.c)}V${py(first.r)}`,
              color: first.color,
            })
          }
          previous = first
        }
      }
    }

    for (const line of lines) s.path(line.d, { stroke: line.color, width: U * 0.0016, opacity: p.formation === 'histogram' ? 0.8 : 0.4 })
    if (textRect && lines.length) {
      const pad = U * 0.015
      s.rect(textRect.x - pad, textRect.y - pad, textRect.w + pad * 2, textRect.h + pad * 2, { fill: pal.ground })
    }
    const thin = Math.max(1.5, cell * 0.05)
    const shape = env.tiling ? 'brand' : p.shape
    const beat = createRng(hashSeed(seed, 74))
    for (const t of tiles) {
      const wink = 1 - p.pulse * (0.5 + 0.5 * Math.sin((beat() + p.twinkle) * TAU))
      if (inText(t.c, t.r)) continue
      const [x, y] = env.push(px(t.c), py(t.r))
      const draw = (size: number, paint: Parameters<typeof s.rect>[4]) => {
        if (size <= 0) return
        if (shape === 'circle') s.circle(x, y, size / 2, paint)
        else if (shape === 'diamond') s.path(diamond(x, y, size / 2), paint)
        else if (shape === 'plus') s.path(plus(x, y, size / 2), paint)
        else s.rect(x - size / 2, y - size / 2, size, size, paint, size * p.corner)
      }
      const size = cell * (1 - p.inset) * t.size * wink
      if (size < cell * 0.03) continue
      if (shape === 'brand') {
        env.glyph(x, y, size * (t.ghost ? 0.5 : 1), t.ghost ? mixHex(pal.ground, t.color, 0.35) : t.color)
        continue
      }
      if (t.ghost) {
        draw(size * 0.6, { stroke: mixHex(pal.ground, t.color, 0.35), width: thin * 0.7 })
        continue
      }
      if (p.glow) {
        draw(size + cell * 0.9 * wink, { fill: t.color, opacity: 0.09 })
        draw(size + cell * 0.45 * wink, { fill: t.color, opacity: 0.16 })
      }
      if (p.outline) draw(size - thin, { fill: mixHex(pal.ground, t.color, 0.15), stroke: t.color, width: thin })
      else draw(size, { fill: t.color })
    }
  },
}
