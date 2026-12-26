import rough from 'roughjs'
import type { Options } from 'roughjs/bin/core'
import { mixHex } from './color'
import {
  applyMatrix, cubicAt, emptyBounds, growBounds, lerp, mapSegs, multiply, rotate, scale, segsToPath, splitCubic, translate,
} from './geometry'
import { createRng, hashSeed, noise2 } from './random'
import type { Asset, Matrix, Pt, Seg, Shape, Swatch, VectorSettings } from './types'

export interface ArtPath {
  d: string
  fill: string
  stroke: string
  strokeWidth: number
}

/** Structured result, so the preview, the exporters and the other studios share one source. */
export interface Artwork {
  view: { x: number; y: number; w: number; h: number }
  background: string | null
  motifs: ArtPath[][]
  placements: { matrix: Matrix; motif: number }[]
  /** True when copies had to share one drawing to keep things responsive. */
  sharedCopies: boolean
}

const generator = rough.generator()
/** Above this many segments across all copies, copies reuse one drawing. */
const REDRAW_BUDGET = 9000
/** rough.js offsets are tuned for ~200px drawings; this suits an 800-unit canvas. */
const ROUGH_REACH = 3.2

const curveLength = (from: Pt, p: [number, number, number, number, number, number]) => {
  let len = 0
  let prev = from
  for (let i = 1; i <= 6; i++) {
    const next = cubicAt(from, p, i / 6)
    len += Math.hypot(next[0] - prev[0], next[1] - prev[1])
    prev = next
  }
  return len
}

/**
 * Wobble bends the whole drawing through a smooth noise field, so neighbouring
 * shapes stay attached. Bowing for straight lines is rough.js's own; curves get
 * the equivalent here because rough.js ignores the option for them.
 */
function deform(segs: Seg[], s: VectorSettings, seed: number, rng: () => number): Seg[] {
  if (s.wobble === 0 && s.bowing === 0) return segs
  const f = 1 / s.wobbleScale
  const push = (x: number, y: number): Pt =>
    s.wobble === 0
      ? [x, y]
      : [x + noise2(x * f, y * f, seed) * s.wobble, y + noise2(x * f + 57.3, y * f - 31.7, seed) * s.wobble]
  const step = Math.max(30, s.wobbleScale / 3)
  const out: Seg[] = []
  let cur: Pt = [0, 0]
  const pushCurve = (from: Pt, p: [number, number, number, number, number, number]) => {
    const a = push(p[0], p[1])
    const b = push(p[2], p[3])
    const end = push(p[4], p[5])
    if (s.bowing) {
      const start = push(...from)
      const k = s.bowing * 0.02 * (rng() * 2 - 1)
      const nx = (end[1] - start[1]) * k
      const ny = (start[0] - end[0]) * k
      a[0] += nx
      a[1] += ny
      b[0] += nx
      b[1] += ny
    }
    out.push({ k: 'C', p: [...a, ...b, ...end] })
  }
  for (const seg of segs) {
    if (seg.k === 'M') {
      out.push({ k: 'M', p: push(...seg.p) })
      cur = seg.p
      continue
    }
    if (seg.k === 'L' && s.wobble === 0) {
      out.push(seg)
      cur = seg.p
      continue
    }
    const cubic: [number, number, number, number, number, number] =
      seg.k === 'C'
        ? seg.p
        : [
            lerp(cur[0], seg.p[0], 1 / 3), lerp(cur[1], seg.p[1], 1 / 3),
            lerp(cur[0], seg.p[0], 2 / 3), lerp(cur[1], seg.p[1], 2 / 3),
            seg.p[0], seg.p[1],
          ]
    const n = s.wobble === 0 ? 1 : Math.min(40, Math.max(1, Math.ceil(curveLength(cur, cubic) / step)))
    for (const piece of splitCubic(cur, cubic, n)) {
      pushCurve(cur, piece)
      cur = [piece[4], piece[5]]
    }
  }
  return out
}

interface Colors {
  outline: string
  paper: string | null
  fillFor: (shape: Shape) => string
}

function resolveColors(asset: Asset, palette: Swatch[], seed: number, s: VectorSettings): Colors {
  const outline = (palette.find((c) => c.id === s.outlineId) ?? palette[0]).color
  const paper = palette.find((c) => c.id === s.paperId)?.color ?? null
  const rest = palette.filter((c) => c.color !== outline && c.color !== paper).map((c) => c.color)
  const fills = rest.length ? rest : [outline]
  if (s.colorMode === 'shuffle') {
    const rng = createRng(hashSeed(seed, 77))
    const keys = Math.max(0, ...asset.shapes.map((x) => x.colorKey)) + 1
    // Deal shuffled rounds, so every colour gets used before any repeats.
    const dealt: string[] = []
    while (dealt.length < keys) {
      const round = [...fills]
      for (let i = round.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[round[i], round[j]] = [round[j], round[i]]
      }
      dealt.push(...round)
    }
    return { outline, paper, fillFor: (x) => dealt[x.colorKey] }
  }
  if (s.colorMode === 'original') {
    return { outline, paper, fillFor: (x) => x.fill ?? x.stroke ?? outline }
  }
  return { outline, paper, fillFor: (x) => fills[x.colorKey % fills.length] }
}

/**
 * Dot fill. rough.js's own version uses unseeded randomness, ignores the angle
 * and emits two full ellipses per dot; here a dot is one zero-length round stroke.
 */
function dotFill(segs: Seg[], gap: number, angle: number, rng: () => number): string {
  const turn = rotate(-angle)
  const back = rotate(angle)
  const edges: [Pt, Pt][] = []
  let start: Pt = [0, 0]
  let cur: Pt = [0, 0]
  const edgeTo = (p: Pt) => {
    edges.push([cur, p])
    cur = p
  }
  for (const seg of mapSegs(segs, (x, y) => applyMatrix(turn, x, y))) {
    if (seg.k === 'M') {
      edgeTo(start)
      start = cur = seg.p
    } else if (seg.k === 'L') {
      edgeTo(seg.p)
    } else {
      const from = cur
      for (let i = 1; i <= 10; i++) edgeTo(cubicAt(from, seg.p, i / 10))
    }
  }
  edgeTo(start)
  const ys = edges.flatMap(([a, b]) => [a[1], b[1]])
  const bottom = ys.reduce((m, y) => Math.max(m, y), -Infinity)
  let row = Math.ceil(ys.reduce((m, y) => Math.min(m, y), Infinity) / gap)
  let d = ''
  for (; row * gap < bottom; row++) {
    const y = row * gap
    const crossings = edges
      .filter(([a, b]) => a[1] <= y !== b[1] <= y)
      .map(([a, b]) => a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
      .sort((a, b) => a - b)
    const offset = row % 2 ? gap / 2 : 0
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      for (let x = Math.ceil((crossings[i] - offset) / gap) * gap + offset; x < crossings[i + 1]; x += gap) {
        const [px, py] = applyMatrix(back, x + (rng() - 0.5) * gap * 0.4, y + (rng() - 0.5) * gap * 0.4)
        d += `M${px.toFixed(1)} ${py.toFixed(1)}h0`
      }
    }
  }
  return d
}

function drawMotif(asset: Asset, s: VectorSettings, seed: number, copy: number, colors: Colors): ArtPath[] {
  const paths: ArtPath[] = []
  asset.shapes.forEach((shape, index) => {
    const shapeSeed = hashSeed(seed, copy, index)
    const segs = deform(shape.segs, s, hashSeed(seed, copy), createRng(shapeSeed))
    const d = segsToPath(segs)
    const color = colors.fillFor(shape)
    const isInk = shape.role === 'ink'
    const filled = isInk || (shape.fill !== null && s.fillStyle !== 'none')
    // An open line with no fill is the drawing itself, so it ignores the outline toggle.
    const outlined = isInk || shape.fill === null || (s.outline && shape.role !== 'region')
    const inkColor = s.colorMode === 'original' ? shape.fill! : colors.outline
    let stroke = colors.outline
    if (isInk) stroke = inkColor
    else if (s.colorMode === 'original' && shape.stroke) stroke = shape.stroke

    if (filled && !isInk && s.backing && colors.paper && s.fillStyle !== 'solid') {
      paths.push({ d, fill: mixHex(colors.paper, color, s.backingTint), stroke: 'none', strokeWidth: 0 })
    }
    const dotted = filled && !isInk && s.fillStyle === 'dots'
    if (dotted) {
      const dots = dotFill(segs, s.hachureGap, s.hachureAngle, createRng(shapeSeed + 1))
      if (dots) paths.push({ d: dots, fill: 'none', stroke: color, strokeWidth: s.fillWeight * 1.6 })
    }
    const strokeWidth = isInk ? Math.max(0.75, s.strokeWidth * 0.3) : s.strokeWidth
    const options: Options = {
      seed: shapeSeed,
      roughness: s.roughness,
      bowing: s.bowing,
      maxRandomnessOffset: isInk ? ROUGH_REACH / 2 : ROUGH_REACH,
      stroke: outlined ? stroke : 'none',
      strokeWidth,
      disableMultiStroke: !s.doubleStroke,
      fill: filled && !dotted ? (isInk ? inkColor : color) : undefined,
      fillStyle: isInk || s.fillStyle === 'none' ? 'solid' : s.fillStyle,
      fillWeight: s.fillWeight,
      hachureGap: s.hachureGap,
      hachureAngle: s.hachureAngle,
      dashOffset: s.hachureGap * 1.2,
      dashGap: s.hachureGap * 0.8,
      zigzagOffset: s.hachureGap * 0.7,
    }
    const drawable = generator.path(d, options)
    for (const set of drawable.sets) {
      if (!set.ops.length) continue
      const data = generator.opsToPath(set, 1)
      if (set.type === 'path') paths.push({ d: data, fill: 'none', stroke, strokeWidth })
      else if (set.type === 'fillPath') paths.push({ d: data, fill: options.fill!, stroke: 'none', strokeWidth: 0 })
      else paths.push({ d: data, fill: 'none', stroke: color, strokeWidth: s.fillWeight })
    }
  })
  return paths
}

function layoutCopies(asset: Asset, s: VectorSettings, seed: number): Matrix[] {
  const turned = rotate(s.rotate)
  const box = emptyBounds()
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) growBounds(box, ...applyMatrix(turned, (x * asset.width) / 2, (y * asset.height) / 2))
  }
  // A floor keeps thin artwork, such as a single line, from stacking on itself.
  const w = Math.max(box.x1 - box.x0, 40) * (1 + s.spacing)
  const h = Math.max(box.y1 - box.y0, 40) * (1 + s.spacing)
  const slots: Matrix[] = []
  switch (s.layout) {
    case 'single':
      slots.push(scale(1))
      break
    case 'mirror-x':
      slots.push(translate(-w / 2, 0), multiply(translate(w / 2, 0), scale(-1, 1)))
      break
    case 'mirror-y':
      slots.push(translate(0, -h / 2), multiply(translate(0, h / 2), scale(1, -1)))
      break
    case 'quad':
      for (const y of [-1, 1]) {
        for (const x of [-1, 1]) slots.push(multiply(translate((x * w) / 2, (y * h) / 2), scale(-x, -y)))
      }
      break
    case 'radial':
      for (let i = 0; i < s.radialCount; i++) {
        const flip = s.alternateFlip && i % 2 === 1 ? -1 : 1
        slots.push(
          multiply(rotate((360 / s.radialCount) * i), multiply(translate(0, -s.radialRadius), scale(flip, 1))),
        )
      }
      break
    case 'grid':
      for (let r = 0; r < s.rows; r++) {
        for (let c = 0; c < s.cols; c++) {
          const flip = s.alternateFlip && (r + c) % 2 === 1 ? -1 : 1
          slots.push(multiply(translate((c - (s.cols - 1) / 2) * w, (r - (s.rows - 1) / 2) * h), scale(flip, 1)))
        }
      }
      break
  }
  const rng = createRng(hashSeed(seed, 4242))
  return slots.map((slot) => {
    const [dx, dy, spin, size] = [rng(), rng(), rng(), rng()].map((v) => (v * 2 - 1) * s.scatter)
    const jitter = multiply(translate(dx * w * 0.2, dy * h * 0.2), multiply(rotate(spin * 60), scale(1 + size * 0.45)))
    return multiply(slot, multiply(jitter, turned))
  })
}

export function buildArtwork(asset: Asset, palette: Swatch[], seed: number, s: VectorSettings): Artwork {
  const colors = resolveColors(asset, palette, seed, s)
  const matrices = layoutCopies(asset, s, seed)
  const segments = asset.shapes.reduce((n, x) => n + x.segs.length, 0)
  const wantsRedraw = s.redrawCopies && matrices.length > 1
  const redraw = wantsRedraw && segments * matrices.length <= REDRAW_BUDGET

  const view = emptyBounds()
  for (const m of matrices) {
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) growBounds(view, ...applyMatrix(m, (x * asset.width) / 2, (y * asset.height) / 2))
    }
  }
  const pad = 50 + s.wobble + s.strokeWidth + s.roughness * ROUGH_REACH * 2
  const x = Math.floor(view.x0 - pad)
  const y = Math.floor(view.y0 - pad)
  return {
    view: { x, y, w: Math.ceil(view.x1 + pad) - x, h: Math.ceil(view.y1 + pad) - y },
    background: s.transparent ? null : colors.paper,
    motifs: (redraw ? matrices : [0]).map((_, i) => drawMotif(asset, s, seed, i, colors)),
    placements: matrices.map((matrix, i) => ({ matrix, motif: redraw ? i : 0 })),
    sharedCopies: wantsRedraw && !redraw,
  }
}
