import { multiply, rotate, scale, translate } from '../../lib/geometry'
import type { FillStyle, LayoutMode, VectorSettings } from '../../lib/types'
import { buildArtwork } from '../../lib/vector'
import { ui, type Effect } from '../../poster/types'

type P = Omit<VectorSettings, 'outlineColor' | 'paper'> & { cap: string; outlineId: string; reveal: number }

const c = ui<P>()
const hatched = (p: P) => p.fillStyle !== 'solid' && p.fillStyle !== 'none'
const repeated = (p: P) => p.layout !== 'single'
const FILLS: Record<FillStyle, string> = {
  hachure: 'Hachure', 'cross-hatch': 'Cross', zigzag: 'Zigzag', 'zigzag-line': 'Waves', dots: 'Dots', dashed: 'Dashed', solid: 'Solid', none: 'None',
}
const LAYOUTS: Record<LayoutMode, string> = {
  single: 'Single', 'mirror-x': 'Mirror ↔', 'mirror-y': 'Mirror ↕', quad: 'Four-way', radial: 'Radial', grid: 'Grid',
}

/** The first `share` of a path's strokes, so a drawing can draw itself. */
function firstStrokes(d: string, share: number) {
  if (share >= 1) return d
  const strokes = d.split(/(?=M)/)
  return strokes.slice(0, Math.ceil(strokes.length * share)).join('')
}

export const handDrawn: Effect<P> = {
  label: 'Hand-drawn',
  vector: true,
  defaults: {
    roughness: 1.2, bowing: 1, wobble: 8, wobbleScale: 220, wobblePhase: 0,
    outline: true, strokeWidth: 4, doubleStroke: true, cap: 'round', reveal: 1,
    fillStyle: 'hachure', hachureGap: 11, hachureAngle: -41, fillWeight: 3.5, backing: true, backingTint: 0.2,
    colorMode: 'palette', outlineId: 'auto',
    layout: 'single', zoom: 1, spacing: 0.05, radialCount: 6, radialRadius: 520, cols: 3, rows: 3,
    alternateFlip: false, rotate: 0, scatter: 0, redrawCopies: true,
  },
  layout: { style: 'none', position: 'bottom' },
  tiles: true,
  showsBrand: () => true,
  controls: [
    c.heading('Line'),
    c.slider('wobble', 'Wobble', 0, 80),
    c.slider('wobbleScale', 'Wobble size', 60, 600, 5),
    c.cycle('wobblePhase', 'Wobble phase', (p) => p.wobble > 0),
    c.slider('roughness', 'Roughness', 0, 6, 0.1),
    c.slider('bowing', 'Bowing', 0, 10, 0.1),
    c.slider('strokeWidth', 'Stroke weight', 0.5, 20, 0.5),
    c.choice('cap', 'Line cap', { round: 'Round', butt: 'Flat', square: 'Square' }),
    c.toggle('outline', 'Outline shapes'),
    c.toggle('doubleStroke', 'Double stroke'),
    c.slider('reveal', 'Drawn so far', 0, 1, 0.01),
    c.heading('Fill'),
    c.choice('fillStyle', 'Fill style', FILLS, 4),
    c.slider('hachureGap', 'Gap', 4, 50, 0.5, hatched),
    c.slider('hachureAngle', 'Angle', -90, 90, 1, hatched, '°'),
    c.slider('fillWeight', 'Fill weight', 0.5, 20, 0.5, hatched),
    c.toggle('backing', 'Opaque shapes', hatched),
    c.slider('backingTint', 'Tint behind fill', 0, 1, 0.05, (p) => hatched(p) && p.backing),
    c.choice('colorMode', 'Colour source', { palette: 'Palette', shuffle: 'Shuffle', original: 'Original' }),
    c.swatch('outlineId', 'Outline'),
    c.heading('Repeat'),
    c.choice('layout', 'Repeat layout', LAYOUTS, 3),
    c.slider('radialCount', 'Copies', 2, 24, 1, (p) => p.layout === 'radial'),
    c.slider('radialRadius', 'Radius', 0, 1600, 10, (p) => p.layout === 'radial'),
    c.slider('cols', 'Columns', 1, 8, 1, (p) => p.layout === 'grid'),
    c.slider('rows', 'Rows', 1, 8, 1, (p) => p.layout === 'grid'),
    c.slider('spacing', 'Spacing', -0.6, 1, 0.05, (p) => repeated(p) && p.layout !== 'radial'),
    c.toggle('alternateFlip', 'Flip every other copy', (p) => p.layout === 'radial' || p.layout === 'grid'),
    c.slider('zoom', 'Size', 0.3, 4, 0.05),
    c.slider('rotate', 'Rotate', -180, 180, 1, undefined, '°'),
    c.slider('scatter', 'Scatter', 0, 1, 0.05, repeated),
    c.toggle('redrawCopies', 'Redraw each copy', repeated),
  ],
  motion: [
    { target: 'seed', curve: 'step', amount: 1, rate: 6 },
    { target: 'p:rotate', curve: 'sine', amount: 0.02, rate: 1 },
  ],
  ground: () => 'light',
  render({ s, W, H, asset, seed, pal, palette, tiling, brand }, p) {
    if (!asset) return
    const { cap, outlineId, reveal, ...settings } = p
    // The brand as a tile means a grid of drawings, unless a repeat is already set.
    if (tiling && p.layout === 'single') Object.assign(settings, { layout: 'grid', cols: 3, rows: Math.max(1, Math.round((3 * H) / W)) })
    const art = buildArtwork(asset, palette, seed, {
      ...settings, paper: pal.ground, outlineColor: palette.find((x) => x.id === outlineId)?.color ?? pal.fg,
    })
    const { x, y, w, h } = art.view
    const fit = Math.min(W / w, H / h) * p.zoom
    // The shared brand sliders place the drawing; a mask uses them for its own shape.
    const placed = brand.drive === 'mask' || brand.drive === 'repel'
      ? translate(W / 2, H / 2)
      : multiply(translate(W / 2 + brand.x * W, H / 2 + brand.y * H), multiply(rotate(brand.rotate), scale(brand.scale)))
    const place = multiply(placed, multiply(scale(fit), translate(-x - w / 2, -y - h / 2)))
    art.motifs.forEach((paths, i) =>
      s.define(`motif${i}`, () => {
        paths.forEach((path, j) => {
          const share = reveal * paths.length - j
          if (share <= 0) return
          if (path.stroke === 'none') s.path(path.d, { fill: path.fill, evenodd: true })
          else {
            // Dots are zero-length strokes, which only round caps make visible.
            const dots = path.d.endsWith('h0')
            s.path(firstStrokes(path.d, share), {
              stroke: path.stroke, width: path.strokeWidth, cap: dots ? 'round' : (cap as 'round'), join: 'round',
            })
          }
        })
      }),
    )
    for (const { matrix, motif } of art.placements) s.use(`motif${motif}`, multiply(place, matrix))
  },
}
