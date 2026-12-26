import { mixHex } from '../../lib/color'
import { createRng, hashSeed, noise2 } from '../../lib/random'
import type { Effect } from '../../poster/types'

interface Tile { c: number; r: number; color: string; size: number; ghost?: boolean }

export const mosaic: Effect<'mosaic'> = {
  id: 'mosaic',
  label: 'Tile mosaic',
  vector: true,
  defaults: {
    formation: 'bars', tile: 36, density: 0.55, inset: 0.12, corner: 0, glow: false, outline: false, grid: 0.06, connectors: true,
  },
  text: { headline: 'Every signal, in one place.', sub: 'A live picture of everything you run.', font: 'sans', align: 'left', position: 'top' },
  textStyle: 'free',
  controls: [
    { type: 'choice', key: 'formation', label: 'Formation', options: [{ value: 'emblem', label: 'Emblem' }, { value: 'bars', label: 'Data bars' }, { value: 'scatter', label: 'Scatter' }] },
    { type: 'slider', key: 'tile', label: 'Tile size', min: 14, max: 180, step: 2 },
    { type: 'slider', key: 'density', label: 'Density', min: 0.05, max: 1, step: 0.05 },
    { type: 'slider', key: 'inset', label: 'Gap between tiles', min: 0, max: 0.7, step: 0.01 },
    { type: 'slider', key: 'corner', label: 'Corner radius', min: 0, max: 0.5, step: 0.01 },
    { type: 'toggle', key: 'glow', label: 'Glow' },
    { type: 'toggle', key: 'outline', label: 'Outline only' },
    { type: 'toggle', key: 'connectors', label: 'Connector lines' },
    { type: 'slider', key: 'grid', label: 'Grid strength', min: 0, max: 0.5, step: 0.01 },
  ],
  ground: () => 'dark',
  render({ s, W, H, U, pal, seed, textRect }, p) {
    s.rect(0, 0, W, H, { fill: pal.ground })
    const cell = p.tile * (U / 1080)
    // Odd counts keep one tile exactly on the page centre.
    const halfC = Math.ceil(W / cell / 2)
    const halfR = Math.ceil(H / cell / 2)
    const px = (c: number) => W / 2 + c * cell
    const py = (r: number) => H / 2 + r * cell
    const rng = createRng(hashSeed(seed, 71))
    const colors = pal.colors
    const tiles: Tile[] = []
    const lines: { d: string; color: string }[] = []
    const inText = (c: number, r: number) => {
      if (!textRect) return false
      const pad = cell / 2 + U * 0.03
      return px(c) > textRect.x - pad && px(c) < textRect.x + textRect.w + pad && py(r) > textRect.y - pad && py(r) < textRect.y + textRect.h + pad
    }

    if (p.grid > 0) {
      let d = ''
      for (let c = -halfC; c <= halfC + 1; c++) d += `M${px(c - 0.5)} 0V${H}`
      for (let r = -halfR; r <= halfR + 1; r++) d += `M0 ${py(r - 0.5)}H${W}`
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
      const reach = Math.max(2, Math.min(9, Math.floor(room / cell) - 1))
      const ring = (a: number, b: number) => colors[(a + b * 2) % colors.length]
      for (let a = 0; a <= reach; a++) {
        for (let b = 0; b <= a; b++) {
          const far = Math.hypot(a, b) / reach
          const roll = rng()
          const on = a + b === 0 || (far <= 1.15 && roll < p.density * (1.35 - far * 0.8))
          const ghost = !on && far <= 1.15 && rng() < 0.35
          if (!on && !ghost) continue
          const size = far > 0.75 && rng() < 0.5 ? 0.6 : 1
          // Mirror across both axes and the diagonal for eightfold symmetry.
          const seen = new Set<string>()
          for (const [x, y] of [[a, b], [b, a]]) {
            for (const sx of [-1, 1]) {
              for (const sy of [-1, 1]) {
                const key = `${x * sx},${y * sy}`
                if (seen.has(key)) continue
                seen.add(key)
                tiles.push({ c: x * sx, r: y * sy + mid, color: ring(a, b), size, ghost })
              }
            }
          }
        }
      }
      if (p.connectors) {
        const n = reach + 1
        for (const [x, y] of [[n, n], [-n, n], [n, -n], [-n, -n], [n, 0], [-n, 0], [0, n], [0, -n]]) {
          const color = colors[1 % colors.length]
          lines.push({ d: `M${px(0)} ${py(mid)}L${px(x)} ${py(y + mid)}`, color })
          tiles.push({ c: x, r: y + mid, color, size: 0.6 })
        }
      }
    } else if (p.formation === 'bars') {
      const floor = Math.floor((H / 2 + cell / 2) / cell)
      const ceiling = textRect && textRect.y < H / 2 ? (textRect.y + textRect.h + U * 0.05 - H / 2) / cell : -halfR * 0.8
      const rise = Math.max(2, floor - ceiling)
      for (let c = -halfC; c <= halfC; c++) {
        const t = (c + halfC) / (halfC * 2 || 1)
        const wave = noise2(c * 0.35, 3, hashSeed(seed, 72)) * 0.16
        const height = Math.max(1, Math.round(rise * Math.min(1, Math.max(0.04, 0.06 + t * 0.85 + wave))))
        for (let k = 0; k < height; k++) {
          const depth = k / height
          // The crest is solid; tiles thin out further down.
          if (k >= 3 && rng() > p.density * (1.1 - depth * 0.6)) continue
          tiles.push({ c, r: floor - height + k + 1, color: k < 4 ? colors[k % colors.length] : colors[Math.floor(rng() * colors.length)], size: k < 3 || rng() < 0.6 ? 1 : 0.6 })
        }
        if (p.connectors && rng() < 0.6) {
          const top = py(floor - height + 0.5)
          lines.push({ d: `M${px(c - 0.5)} ${top}V${top + cell * (1 + Math.floor(rng() * 4))}`, color: colors[Math.floor(rng() * colors.length)] })
        }
      }
    } else {
      const walks = Math.max(1, Math.round(p.density * 16 * ((W * H) / (U * U)) * Math.min(2, 50 / p.tile + 0.3)))
      const used = new Set<string>()
      const starts: [number, number][] = []
      let previous: Tile | null = null
      for (let w = 0; w < walks; w++) {
        // Best of several tries, furthest from existing chains, spreads them evenly.
        let c = 0
        let r = 0
        let best = -1
        for (let k = 0; k < 8; k++) {
          const [a, b] = [Math.round((rng() * 2 - 1) * halfC), Math.round((rng() * 2 - 1) * halfR)]
          if (inText(a, b)) continue
          const gap = starts.reduce((m, [x, y]) => Math.min(m, Math.hypot(x - a, y - b)), Infinity)
          if (gap > best) [c, r, best] = [a, b, gap]
        }
        starts.push([c, r])
        const dir = rng() < 0.5 ? -1 : 1
        const length = 3 + Math.floor(rng() * 6)
        let first: Tile | null = null
        for (let k = 0; k < length; k++) {
          const key = `${c},${r}`
          if (!used.has(key) && !inText(c, r) && Math.abs(c) <= halfC && Math.abs(r) <= halfR) {
            used.add(key)
            const tile = { c, r, color: colors[Math.floor(rng() * colors.length)], size: k === 0 || k === length - 1 ? 0.55 : 1 }
            tiles.push(tile)
            first ??= tile
          }
          // Diagonal steps make corner-to-corner chains; the odd turn keeps them loose.
          c += rng() < 0.8 ? dir : -dir
          r += rng() < 0.75 ? 1 : -1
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

    for (const line of lines) s.path(line.d, { stroke: line.color, width: U * 0.0016, opacity: p.formation === 'bars' ? 0.8 : 0.4 })
    if (textRect && lines.length) {
      const pad = U * 0.015
      s.rect(textRect.x - pad, textRect.y - pad, textRect.w + pad * 2, textRect.h + pad * 2, { fill: pal.ground })
    }
    const thin = Math.max(1.5, cell * 0.05)
    for (const t of tiles) {
      if (inText(t.c, t.r)) continue
      const draw = (size: number, paint: Parameters<typeof s.rect>[4]) =>
        s.rect(px(t.c) - size / 2, py(t.r) - size / 2, size, size, paint, size * p.corner)
      const size = cell * (1 - p.inset) * t.size
      if (t.ghost) {
        draw(size * 0.6, { stroke: mixHex(pal.ground, t.color, 0.35), width: thin * 0.7 })
        continue
      }
      if (p.glow) {
        draw(size + cell * 0.9, { fill: t.color, opacity: 0.09 })
        draw(size + cell * 0.45, { fill: t.color, opacity: 0.16 })
      }
      if (p.outline) draw(size - thin, { fill: mixHex(pal.ground, t.color, 0.15), stroke: t.color, width: thin })
      else draw(size, { fill: t.color })
    }
  },
}
