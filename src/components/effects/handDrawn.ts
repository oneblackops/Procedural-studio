import { multiply, scale, translate } from '../../lib/geometry'
import type { VectorSettings } from '../../lib/types'
import { buildArtwork } from '../../lib/vector'

import type { Effect } from '../../poster/types'

export const DEFAULT_VECTOR: VectorSettings = {
  roughness: 1.2, bowing: 1, wobble: 8, wobbleScale: 220,
  outline: true, strokeWidth: 4, doubleStroke: true,
  fillStyle: 'hachure', hachureGap: 11, hachureAngle: -41, fillWeight: 3.5, backing: true, backingTint: 0.2,
  colorMode: 'palette', outlineId: 's0', paperId: 's1', transparent: false,
  layout: 'single', zoom: 1, spacing: 0.05, radialCount: 6, radialRadius: 520, cols: 3, rows: 3,
  alternateFlip: false, rotate: 0, scatter: 0, redrawCopies: true,
}

/** Controls for this mode live in HandDrawnControls.tsx. */
export const handDrawn: Effect<'hand'> = {
  id: 'hand',
  label: 'Hand-drawn',
  vector: true,
  defaults: DEFAULT_VECTOR,
  text: { show: false, headline: 'Drawn by hand.', sub: '', position: 'bottom' },
  textStyle: 'free',
  controls: [],
  ground: () => 'light',
  render({ s, W, H, asset, seed, pal, palette }, p) {
    if (!p.transparent) s.rect(0, 0, W, H, { fill: pal.ground })
    if (!asset) return
    const art = buildArtwork(asset, palette, seed, p)
    const { x, y, w, h } = art.view
    const fit = Math.min(W / w, H / h) * p.zoom
    const place = multiply(translate(W / 2, H / 2), multiply(scale(fit), translate(-x - w / 2, -y - h / 2)))
    art.motifs.forEach((paths, i) =>
      s.define(`motif${i}`, () => {
        for (const path of paths) {
          s.path(path.d, path.stroke === 'none'
            ? { fill: path.fill, evenodd: true }
            : { stroke: path.stroke, width: path.strokeWidth, cap: 'round', join: 'round' })
        }
      }),
    )
    for (const { matrix, motif } of art.placements) s.use(`motif${motif}`, multiply(place, matrix))
  },
}
