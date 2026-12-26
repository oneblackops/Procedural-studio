import { contrast } from '../lib/color'
import { multiply, rotate, scale, segsToPath, translate } from '../lib/geometry'
import { createRng, hashSeed } from '../lib/random'
import type { Asset, Swatch } from '../lib/types'
import { readableOn } from './colors'
import type { Surface } from './surface'
import type { BrandSettings, Pal } from './types'

const paths = new WeakMap<Asset, string[]>()

function assetPaths(asset: Asset): string[] {
  let list = paths.get(asset)
  if (!list) paths.set(asset, (list = asset.shapes.map((x) => segsToPath(x.segs))))
  return list
}

/** Draws the artwork in its own coordinates: centred on 0,0 and 800 units long. */
export function drawAsset(
  s: Surface, asset: Asset, on: string, pal: Pal, color: BrandSettings['color'] = 'original', tint?: string,
) {
  const single = tint ?? readableOn(on, pal.dark, pal.light)
  // A one-colour logo that would vanish into its background is recoloured.
  const paints = new Set(asset.shapes.flatMap((x) => [x.fill, x.stroke]).filter((c) => c !== null))
  const vanishes = paints.size === 1 && contrast([...paints][0], on) < 2
  const flat = color === 'single' || (color === 'original' && vanishes)
  const colors = pal.colors.filter((c) => c !== on)
  assetPaths(asset).forEach((d, i) => {
    const shape = asset.shapes[i]
    if (shape.role === 'region' && color !== 'palette') return
    let fill = shape.fill
    let stroke = shape.stroke
    if (flat || shape.role === 'ink') {
      fill &&= single
      stroke &&= single
    } else if (color === 'palette') {
      const c = colors.length ? colors[shape.colorKey % colors.length] : single
      fill &&= c
      stroke &&= c
    }
    s.path(d, { fill: fill ?? 'none', stroke: stroke ?? undefined, width: shape.strokeWidth, evenodd: true, join: 'round' })
  })
}

/** Hero, tiled and scattered placement. Stamps are drawn by the cards themselves. */
export function drawBrand(
  s: Surface, asset: Asset, brand: BrandSettings, pal: Pal, palette: Swatch[], W: number, H: number, seed: number,
) {
  const U = Math.min(W, H)
  const tint = palette.find((c) => c.id === brand.tintId)?.color
  const longest = Math.max(asset.width, asset.height)
  s.define('brand', () => drawAsset(s, asset, pal.ground, pal, brand.color, tint))
  const place = (x: number, y: number, size: number, spin = 0) =>
    s.use('brand', multiply(translate(x, y), multiply(rotate(brand.rotate + spin), scale(size / longest))))
  s.group({ opacity: brand.opacity, blend: brand.blend }, () => {
    const dx = brand.x * W
    const dy = brand.y * H
    if (brand.placement === 'hero') {
      place(W / 2 + dx, H / 2 + dy, U * 0.55 * brand.scale)
      return
    }
    const size = U * 0.14 * brand.scale
    const step = size * 1.5
    if (brand.placement === 'tile') {
      const cols = Math.ceil(W / step / 2) + 1
      const rows = Math.ceil(H / step / 2) + 1
      for (let r = -rows; r <= rows; r++) {
        for (let c = -cols; c <= cols; c++) {
          place(W / 2 + (c + (r % 2 ? 0.5 : 0)) * step + (dx % step), H / 2 + r * step + (dy % step), size)
        }
      }
      return
    }
    const rng = createRng(hashSeed(seed, 501))
    const count = Math.min(160, Math.round((W * H) / (step * step * 1.6)))
    const placed: [number, number][] = []
    for (let tries = 0; tries < count * 12 && placed.length < count; tries++) {
      const x = rng() * W
      const y = rng() * H
      if (placed.some(([a, b]) => Math.hypot(a - x, b - y) < step * 0.8)) continue
      placed.push([x, y])
      place(x + dx, y + dy, size * (0.7 + rng() * 0.6), (rng() - 0.5) * 120)
    }
  })
}
