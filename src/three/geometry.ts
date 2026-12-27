import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, type Shape as Outline } from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mapSegs, segsBounds, segsToPath } from '../lib/geometry'
import { traceInk } from '../lib/textOutline'
import type { Asset, Seg, Shape } from '../lib/types'

/** Fronts and backs, and the walls between them, are kept apart so they can differ in colour. */
export interface Part {
  caps: BufferGeometry
  sides: BufferGeometry
  shape: Shape
  /** Which of the shape's own colours it takes. */
  paint: 'fill' | 'stroke'
}

export interface Solid {
  parts: Part[]
  /** Half sizes, with the artwork's longest side 2 units long. */
  half: { x: number; y: number; z: number }
}

export interface SolidShape {
  /** Thickness, as a share of the longest side. */
  depth: number
  bevel: number
  bevelSteps: number
  /** How far the top layer stands out from the bottom one. */
  relief: number
  /** Colour regions of a traced sketch are only wanted when they are coloured. */
  regions: boolean
}

const strokes = new WeakMap<Shape, Seg[]>()

/** A drawn line has no inside to extrude, so its painted outline is used instead. */
function strokeOutline(shape: Shape): Seg[] {
  const known = strokes.get(shape)
  if (known) return known
  const width = Math.max(shape.strokeWidth ?? 1, 3)
  const b = segsBounds(shape.segs)
  const pad = width + 6
  const [w, h] = [b.x1 - b.x0 + pad * 2, b.y1 - b.y0 + pad * 2]
  const k = Math.min(3, 2400 / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * k)
  canvas.height = Math.ceil(h * k)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(k, 0, 0, k, (pad - b.x0) * k, (pad - b.y0) * k)
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#000'
  ctx.stroke(new Path2D(segsToPath(shape.segs)))
  const segs = mapSegs(traceInk(ctx), (x, y) => [x / k + b.x0 - pad, y / k + b.y0 - pad])
  strokes.set(shape, segs)
  return segs
}

const loader = new SVGLoader()

function outlinesOf(segs: Seg[], unit: number): Outline[] {
  // SVG runs down the page and 3D runs up, so the drawing is turned over first.
  const d = segsToPath(mapSegs(segs, (x, y) => [x, -y]))
  const { paths } = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="#000" fill-rule="evenodd"/></svg>`)
  return paths.flatMap((path) => path.toShapes()).filter((outline) => {
    const { w, h } = sizeOf(outline.getPoints(4))
    return w > unit * 0.001 && h > unit * 0.001
  })
}

function sizeOf(points: { x: number; y: number }[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    x1 = Math.max(x1, p.x)
    y0 = Math.min(y0, p.y)
    y1 = Math.max(y1, p.y)
  }
  return { w: x1 - x0, h: y1 - y0 }
}

const CREASE = (38 * Math.PI) / 180

/** Splits an extrusion into flat faces and smoothly shaded walls. */
function split(geometry: ExtrudeGeometry, smooth: boolean): [BufferGeometry, BufferGeometry] {
  const position = geometry.getAttribute('position')
  const pick = (material: number) => {
    const values: number[] = []
    for (const g of geometry.groups) {
      if (g.materialIndex !== material) continue
      for (let i = g.start; i < g.start + g.count; i++) values.push(position.getX(i), position.getY(i), position.getZ(i))
    }
    const out = new BufferGeometry()
    out.setAttribute('position', new Float32BufferAttribute(values, 3))
    out.computeVertexNormals()
    return out
  }
  const [caps, walls] = [pick(0), pick(1)]
  geometry.dispose()
  return [caps, smooth ? toCreasedNormals(walls, CREASE) : walls]
}

/** Turns flat artwork into solid parts, one per colour area. */
export function buildSolid(asset: Asset, s: SolidShape): Solid {
  const longest = Math.max(asset.width, asset.height)
  const unit = 2 / longest
  const layers = asset.shapes.flatMap((shape): { shape: Shape; paint: Part['paint']; segs: Seg[] }[] => {
    if (shape.role === 'region' && !s.regions) return []
    return [
      ...(shape.fill ? [{ shape, paint: 'fill' as const, segs: shape.segs }] : []),
      ...(shape.stroke ? [{ shape, paint: 'stroke' as const, segs: strokeOutline(shape) }] : []),
    ]
  })
  const curves = layers.reduce((n, l) => n + l.segs.filter((x) => x.k === 'C').length, 0)
  // Detailed tracings have short curves already, so they need fewer points on each.
  const curveSegments = Math.max(2, Math.min(18, Math.round(9000 / Math.max(1, curves))))
  const bevel = s.bevel * longest
  // Everything that will share a colour becomes one part, which keeps busy tracings quick to draw.
  const groups = new Map<string, Pick<Part, 'shape' | 'paint'> & { pieces: [BufferGeometry, BufferGeometry][] }>()
  layers.forEach(({ shape, paint, segs }, i) => {
    // Each layer is a touch thicker than the one below, which also stops their faces flickering.
    const depth = longest * (s.depth + Math.max(0.0015, s.relief) * (i / Math.max(1, layers.length - 1)))
    const pieces = outlinesOf(segs, longest).flatMap((outline): [BufferGeometry, BufferGeometry][] => {
      // The bevel grows outwards, so it must stay smaller than any hole it grows into.
      const hole = Math.min(Infinity, ...outline.holes.map((path) => {
        const { w, h } = sizeOf(path.getPoints(4))
        return Math.min(w, h)
      }))
      const edge = Math.min(bevel, hole * 0.3, depth * 0.48)
      const core = depth - edge * 2
      try {
        const g = new ExtrudeGeometry(outline, {
          depth: core, curveSegments, steps: 1, bevelEnabled: edge > 0, bevelThickness: edge, bevelSize: edge, bevelSegments: s.bevelSteps,
        })
        g.translate(0, 0, -core / 2)
        g.scale(unit, unit, unit)
        return [split(g, curves < 6000)]
      } catch {
        // A damaged outline is left out; the rest of the artwork is still worth showing.
        return []
      }
    })
    const key = [paint, shape.role, shape[paint], shape.colorKey].join()
    const group = groups.get(key)
    if (group) group.pieces.push(...pieces)
    else if (pieces.length) groups.set(key, { shape, paint, pieces })
  })
  const parts = [...groups.values()].map(({ shape, paint, pieces }): Part => {
    const [caps, sides] = [mergeGeometries(pieces.map((x) => x[0])), mergeGeometries(pieces.map((x) => x[1]))]
    pieces.flat().forEach((g) => g.dispose())
    return { caps, sides, shape, paint }
  })
  const grow = s.bevel * 2
  return {
    parts,
    half: { x: asset.width / longest + grow, y: asset.height / longest + grow, z: s.depth + Math.max(0.0015, s.relief) },
  }
}
