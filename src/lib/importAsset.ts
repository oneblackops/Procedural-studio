import { mapSegs, segsBounds, emptyBounds } from './geometry'
import { importSvg } from './svgImport'
import { wordmarkShapes } from './textOutline'
import { loadImage, traceImage } from './trace'
import type { Asset, AssetSource, ImportOptions, Shape } from './types'

export const ART_SIZE = 800
const MAX_SHAPES = 600

const area = (s: Shape) => {
  const b = segsBounds(s.segs)
  return (b.x1 - b.x0) * (b.y1 - b.y0)
}

export async function importAsset(source: AssetSource, options: ImportOptions): Promise<Asset> {
  const notes: string[] = []
  let shapes: Shape[]
  if (source.kind === 'svg') {
    const result = importSvg(source.text, options.removeBackground)
    shapes = result.shapes
    notes.push(...result.notes)
  } else if (source.kind === 'text') {
    if (!source.text.trim()) throw new Error('Type a word to use as the brand.')
    shapes = wordmarkShapes(source)
  } else {
    shapes = await traceImage(source.dataUrl, options)
  }
  if (!shapes.length) {
    throw new Error(
      source.kind === 'svg'
        ? 'No drawable shapes were found in this SVG.'
        : source.kind === 'text'
          ? 'This font has no visible letters for that text.'
          : 'Nothing was traced. Adjust the trace settings or try a higher-contrast image.',
    )
  }
  if (shapes.length > MAX_SHAPES) {
    notes.push(`Showing the ${MAX_SHAPES} largest of ${shapes.length} shapes to stay responsive.`)
    const keep = new Set([...shapes].sort((a, b) => area(b) - area(a)).slice(0, MAX_SHAPES))
    shapes = shapes.filter((s) => keep.has(s))
  }

  const b = emptyBounds()
  for (const s of shapes) segsBounds(s.segs, b)
  const k = ART_SIZE / (Math.max(b.x1 - b.x0, b.y1 - b.y0) || 1)
  const cx = (b.x0 + b.x1) / 2
  const cy = (b.y0 + b.y1) / 2
  return {
    shapes: shapes.map((s) => ({
      ...s,
      strokeWidth: (s.strokeWidth ?? 0) * k,
      segs: mapSegs(s.segs, (x, y) => [(x - cx) * k, (y - cy) * k]),
    })),
    width: (b.x1 - b.x0) * k,
    height: (b.y1 - b.y0) * k,
    notes,
    image: source.kind === 'raster' ? await loadImage(source.dataUrl) : undefined,
  }
}
