import { applyMatrix, multiply, pathToSegs, translate } from '../../lib/geometry'
import { hexChannels } from '../../lib/color'
import { outlineText } from '../../lib/textOutline'
import type { Asset, Matrix, Seg } from '../../lib/types'
import { renderPoster } from '../../poster/render'
import { replay, SceneSurface, SvgSurface, type Blend, type Paint, type SceneNode, type TextPaint } from '../../poster/surface'
import { measure } from '../../poster/text'
import { canvasSize, type PosterDoc } from '../../poster/types'
import { embeddedFontCss } from '../../state/fontStore'
import { applyMotion, frameCount, loopSeconds, type MotionSettings } from './curves'

type Progress = (share: number, note?: string) => void
type Breathe = () => Promise<void>

/** Above this, players and editors struggle to open the file. */
const MAX_BYTES = 30e6
/** Below this it is worth trading size for smoothness. */
const GOOD_BYTES = 12e6

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const keys = new WeakMap<object, string>()

/** Nodes with equal keys draw the same thing. */
function keyOf(node: SceneNode | SceneNode[]): string {
  let key = keys.get(node)
  if (key === undefined) {
    if (Array.isArray(node)) key = node.map(keyOf).join('\n')
    else if (node.k === 'group') key = `g${JSON.stringify(node.options)}[${keyOf(node.children)}]`
    else if (node.k === 'use') key = `u${node.matrix.join()}[${keyOf(node.children)}]`
    else if (node.k === 'finish') key = node.key
    else key = JSON.stringify(node)
    keys.set(node, key)
  }
  return key
}

const same = <T>(items: T[], key: (item: T) => unknown) => {
  const first = key(items[0])
  return items.every((x) => key(x) === first)
}

/** One poster per sampled moment, as comparable data. */
async function sample(doc: PosterDoc, asset: Asset | null, motion: MotionSettings, count: number, progress: Progress, breathe: Breathe) {
  const frames: SceneNode[][] = []
  for (let i = 0; i < count; i++) {
    const surface = new SceneSurface()
    renderPoster(surface, applyMotion(doc, motion, i / count), asset)
    frames.push(surface.nodes)
    progress(((i + 1) / count) * 0.6, 'Drawing frames')
    await breathe()
  }
  return frames
}

interface Pose { matrix: Matrix; opacity: number }

/** If only position, turn, size or opacity change between frames, how; otherwise null. */
function poses(column: SceneNode[]): { list: Pose[]; still: SceneNode } | null {
  const first = column[0]
  if (first.k === 'use' && column.every((n) => n.k === 'use') && same(column, (n) => keyOf((n as typeof first).children))) {
    return {
      list: column.map((n) => ({ matrix: (n as typeof first).matrix, opacity: 1 })),
      still: { ...first, matrix: IDENTITY },
    }
  }
  if (first.k === 'group' && column.every((n) => n.k === 'group')) {
    const groups = column as (typeof first)[]
    // A clip moves with the matrix, so it only has to stay the same itself.
    if (!same(groups, (n) => `${n.options.clip}|${n.options.blend}|${keyOf(n.children)}`)) return null
    return {
      list: groups.map((n) => ({ matrix: n.options.matrix ?? IDENTITY, opacity: n.options.opacity ?? 1 })),
      still: { ...first, options: { clip: first.options.clip, blend: first.options.blend } },
    }
  }
  if (first.k === 'text' && column.every((n) => n.k === 'text')) {
    const texts = column as (typeof first)[]
    if (!same(texts, (n) => n.value + JSON.stringify(n.paint))) return null
    return { list: texts.map((n) => ({ matrix: translate(n.x, n.y), opacity: 1 })), still: { ...first, x: 0, y: 0 } }
  }
  if (first.k === 'path' && column.every((n) => n.k === 'path')) return pathPoses(column as (typeof first)[])
  return null
}

const parsed = new Map<string, Seg[]>()

function segsOf(d: string): Seg[] {
  let segs = parsed.get(d)
  if (!segs) parsed.set(d, (segs = pathToSegs(d)))
  return segs
}

/** Spots a shape that only slides or resizes, such as a pulsing tile. */
function pathPoses(column: Extract<SceneNode, { k: 'path' }>[]): { list: Pose[]; still: SceneNode } | null {
  const first = column[0]
  // A gradient stays put on the page while its shape moves, which a transform cannot do.
  if (first.paint.gradient || first.d.length > 400 || !same(column, (n) => JSON.stringify(n.paint))) return null
  const flat = column.map((n) => segsOf(n.d).flatMap((s) => s.p as number[]))
  if (!same(flat, (p) => p.length) || !flat[0].length) return null
  const box = (p: number[]) => {
    const b = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = 0; i < p.length; i += 2) {
      b[0] = Math.min(b[0], p[i])
      b[1] = Math.min(b[1], p[i + 1])
      b[2] = Math.max(b[2], p[i])
      b[3] = Math.max(b[3], p[i + 1])
    }
    return b
  }
  // Measured from the largest frame, so rounding is never magnified.
  const boxes = flat.map(box)
  const spread = (b: number[]) => b[2] - b[0] + b[3] - b[1]
  const main = boxes.reduce((best, b, i) => (spread(b) > spread(boxes[best]) ? i : best), 0)
  const [m, points] = [boxes[main], flat[main]]
  const list: Pose[] = []
  for (const [i, b] of boxes.entries()) {
    const sx = m[2] - m[0] > 0.01 ? (b[2] - b[0]) / (m[2] - m[0]) : 1
    const sy = m[3] - m[1] > 0.01 ? (b[3] - b[1]) / (m[3] - m[1]) : 1
    const [dx, dy] = [b[0] - m[0] * sx, b[1] - m[1] * sy]
    if (first.paint.stroke && Math.abs(sx - 1) + Math.abs(sy - 1) > 0.002) return null
    if (points.some((v, q) => Math.abs((q % 2 ? v * sy + dy : v * sx + dx) - flat[i][q]) > 0.25)) return null
    list.push({ matrix: [sx, 0, 0, sy, dx, dy], opacity: 1 })
  }
  return { list, still: column[main] }
}

/** True for each frame whose step to the next is a jump back rather than movement. */
function jumps(distance: (a: number, b: number) => number, count: number): boolean[] {
  const steps = Array.from({ length: count }, (_, i) => distance(i, (i + 1) % count))
  const usual = [...steps].sort((a, b) => a - b)[Math.floor(count / 2)]
  return steps.map((d) => d > Math.max(usual * 4, 1))
}

const poseDistance = (list: Pose[]) => (a: number, b: number) => {
  const [m, n] = [list[a].matrix, list[b].matrix]
  // How far a point 300 units out travels.
  return Math.hypot(m[4] - n[4], m[5] - n[5]) + 300 * Math.max(...[0, 1, 2, 3].map((i) => Math.abs(m[i] - n[i])))
}

const runsOf = (list: string[]) => {
  const runs: { from: number; to: number }[] = []
  list.forEach((key, i) => {
    if (i && key === list[i - 1]) runs[runs.length - 1].to = i + 1
    else runs.push({ from: i, to: i + 1 })
  })
  return runs
}

/* ---------- animated SVG ---------- */

const trimmed = (n: number, digits = 3) => String(Number(n.toFixed(digits)))

function svgFrom(frames: SceneNode[][], doc: PosterDoc, motion: MotionSettings): string {
  const { w, h } = canvasSize(doc.canvas)
  const count = frames.length
  const surface = new SvgSurface()
  const css = new Map<string, string>()
  const seconds = trimmed(loopSeconds(motion))
  const often = motion.loop ? 'infinite' : '1 both'
  const at = (i: number) => `${trimmed((i / count) * 100)}%`
  const named = (rules: string) => {
    let name = css.get(rules)
    if (!name) css.set(rules, (name = `k${css.size}`))
    return name
  }

  const flip = (column: SceneNode[][]) => {
    for (const { from, to } of runsOf(column.map(keyOf))) {
      if (!column[from].length) continue
      const rules =
        (from ? `0%{visibility:hidden}${at(from)}{visibility:visible}` : '0%{visibility:visible}') +
        (to < count ? `${at(to)}{visibility:hidden}` : '')
      // Viewers without animation show the first frame.
      surface.raw(`<g style="${from ? 'visibility:hidden;' : ''}animation:${named(rules)} ${seconds}s step-end ${often}">`)
      replay(column[from], surface)
      surface.raw('</g>')
    }
  }

  const emit = (columns: SceneNode[][]) => {
    if (same(columns, keyOf)) return replay(columns[0], surface)
    if (!same(columns, (x) => x.length)) return flip(columns)
    // Neighbours that all need redrawing share one flip-book.
    let waiting = -1
    const settle = (end: number) => {
      if (waiting >= 0) flip(columns.map((x) => x.slice(waiting, end)))
      waiting = -1
    }
    for (let i = 0; i < columns[0].length; i++) {
      const column = columns.map((x) => x[i])
      if (same(column, keyOf)) {
        settle(i)
        replay([column[0]], surface)
        continue
      }
      const pose = poses(column)
      if (pose) {
        settle(i)
        const jump = jumps(poseDistance(pose.list), count)
        const fades = !same(pose.list, (x) => x.opacity)
        const rule = (x: Pose, extra = '') =>
          `{transform:matrix(${x.matrix.map((n, q) => trimmed(n, q < 4 ? 5 : 2)).join()})${fades ? `;opacity:${trimmed(x.opacity)}` : ''}${extra}}`
        const rules = pose.list.map((x, q) => at(q) + rule(x, jump[q] ? ';animation-timing-function:step-end' : '')).join('') +
          `100%${rule(pose.list[motion.loop ? 0 : count - 1])}`
        const steady = fades || pose.list[0].opacity >= 1 ? '' : `opacity:${pose.list[0].opacity};`
        surface.raw(`<g style="${steady}transform:matrix(${pose.list[0].matrix.map((n) => trimmed(n, 5)).join()});animation:${named(rules)} ${seconds}s linear ${often}">`)
        replay([pose.still], surface)
        surface.raw('</g>')
        continue
      }
      const first = column[0]
      if (first.k === 'group' && column.every((n) => n.k === 'group' && JSON.stringify(n.options) === JSON.stringify(first.options))) {
        settle(i)
        surface.group(first.options, () => emit(column.map((n) => (n as typeof first).children)))
        continue
      }
      if (waiting < 0) waiting = i
    }
    settle(columns[0].length)
  }
  emit(frames)
  const rules = [...css].map(([body, name]) => `@keyframes ${name}{${body}}`).join('')
  return surface.toString(w, h, embeddedFontCss, rules)
}

const tooBig = () => new Error('This design changes too much per frame for a vector file. Lower its density or duration, or use MP4 or GIF.')

/** Tries the smoothest frame rate first, then trades it for a file that opens easily. */
async function fitted(
  doc: PosterDoc, asset: Asset | null, motion: MotionSettings, progress: Progress, breathe: Breathe, make: (frames: SceneNode[][]) => string,
) {
  const full = frameCount(motion, Math.min(motion.fps, 30))
  const frames = await sample(doc, asset, motion, full, progress, breathe)
  progress(0.65, 'Building keyframes')
  await breathe()
  try {
    // Two small builds predict the size, so an oversized file is never made.
    const step = Math.floor(full / 5)
    const [small, large] = [2, 5].map((n) => make(frames.filter((_, i) => i % step === 0 && i / step < n)).length)
    const perFrame = Math.max(0, (large - small) / 3)
    const size = (skip: number) => small + perFrame * (full / skip - 2)
    // Frames must divide evenly, or the loop would stumble at its seam.
    const skips = [1, 2, 3, 4, 5].filter((n) => full % n === 0 && full / n >= 5)
    const skip = skips.find((n) => size(n) < GOOD_BYTES) ?? skips[skips.length - 1]
    if (size(skip) > MAX_BYTES * 1.3) throw tooBig()
    progress(0.75, 'Building keyframes')
    await breathe()
    const text = make(frames.filter((_, i) => i % skip === 0))
    if (text.length > MAX_BYTES) throw tooBig()
    return text
  } finally {
    parsed.clear()
  }
}

export const animatedSvg = (doc: PosterDoc, asset: Asset | null, motion: MotionSettings, progress: Progress, breathe: Breathe) =>
  fitted(doc, asset, motion, progress, breathe, (frames) => svgFrom(frames, doc, motion))

/* ---------- Lottie ---------- */

type Json = Record<string, unknown>
interface Bezier { i: number[][]; o: number[][]; v: number[][]; c: boolean }

const BLEND: Record<Blend, number> = { normal: 0, multiply: 1, screen: 2, overlay: 3, 'soft-light': 9, difference: 10 }
const r2 = (n: number) => Math.round(n * 100) / 100
function beziers(segs: Seg[], m: Matrix, closeAll: boolean): Bezier[] {
  const px = (x: number, y: number) => [r2(m[0] * x + m[2] * y + m[4]), r2(m[1] * x + m[3] * y + m[5])]
  const out: Bezier[] = []
  let b: Bezier | null = null
  for (const s of segs) {
    if (s.k === 'M') {
      out.push((b = { v: [px(s.p[0], s.p[1])], i: [[0, 0]], o: [[0, 0]], c: closeAll }))
      continue
    }
    if (!b) continue
    const last = b.v[b.v.length - 1]
    const end = s.k === 'C' ? px(s.p[4], s.p[5]) : px(s.p[0], s.p[1])
    let into = [0, 0]
    if (s.k === 'C') {
      const [c1, c2] = [px(s.p[0], s.p[1]), px(s.p[2], s.p[3])]
      b.o[b.o.length - 1] = [r2(c1[0] - last[0]), r2(c1[1] - last[1])]
      into = [r2(c2[0] - end[0]), r2(c2[1] - end[1])]
    }
    b.v.push(end)
    b.i.push(into)
    b.o.push([0, 0])
  }
  for (const x of out) {
    const n = x.v.length - 1
    // A path that returns to its start is closed; the repeated point folds into the first.
    if (n > 1 && Math.hypot(x.v[0][0] - x.v[n][0], x.v[0][1] - x.v[n][1]) < 0.05) {
      x.c = true
      x.i[0] = x.i[n]
      x.v.pop()
      x.i.pop()
      x.o.pop()
    }
  }
  return out.filter((x) => x.v.length > 1 || !closeAll)
}

const turnOf = ({ v }: Bezier) => v.reduce((sum, [x, y], i) => {
  const [a, b] = v[(i + 1) % v.length]
  return sum + x * b - a * y
}, 0)

/** Holes wind against the largest outline. */
const isHole = (shapes: Bezier[], index: number) => {
  const areas = shapes.map(turnOf)
  const main = areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)
  return areas[index] * main < 0
}

/** Dots by the thousand are far smaller as ellipses than as curves. */
function asCircle({ v, i, c }: Bezier): Json | null {
  if (!c || v.length !== 4) return null
  const [xs, ys] = [v.map((p) => p[0]), v.map((p) => p[1])]
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const [cx, cy, r] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2]
  if (v.some(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - r) > 0.04 + r * 0.01)) return null
  // Sparkles have the same four points, but their curves pull inwards.
  if (i.some(([hx, hy], n) => {
    const [dx, dy] = [v[n][0] - cx, v[n][1] - cy]
    return Math.abs(hx * dx + hy * dy) > r * (0.04 + r * 0.02) || Math.hypot(hx, hy) < r * 0.2
  })) return null
  // The direction matters: a circle running backwards is a hole.
  const turn = (v[1][0] - v[0][0]) * (v[2][1] - v[1][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[1][0])
  return { ty: 'el', d: turn < 0 ? 3 : 1, p: still([r2(cx), r2(cy)]), s: still([r2(r * 2), r2(r * 2)]) }
}

const LINEAR = { i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }
const still = (k: unknown) => ({ a: 0, k })
const rgb = (hex: string) => [...hexChannels(hex).map((v) => Math.round((v / 255) * 1000) / 1000), 1]

/** Shapes a node is made of, in page coordinates. Text is outlined, so players need no fonts. */
function artOf(node: SceneNode, m: Matrix): { shapes: Bezier[]; paint: Paint; scale: number }[] {
  const size = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
  if (node.k === 'path') {
    const { paint } = node
    const g = paint.gradient
    return [{
      shapes: beziers(segsOf(node.d), m, Boolean(g || (paint.fill && paint.fill !== 'none'))), scale: size,
      paint: g ? { ...paint, gradient: { ...g, from: applyMatrix(m, ...g.from), to: applyMatrix(m, ...g.to) } } : paint,
    }]
  }
  if (node.k !== 'text') return []
  const p: TextPaint = node.paint
  const font = { family: p.family, weight: p.weight, italic: p.italic ?? false, tracking: p.tracking ?? 0, leading: 1 }
  const wide = p.align === 'left' ? 0 : measure(node.value, font, p.size)
  const place = multiply(m, [p.size, 0, 0, p.size, node.x - (p.align === 'center' ? wide / 2 : wide), node.y])
  const shapes = outlineText(node.value, font).flatMap((segs) => beziers(segs, place, true))
  return [{ shapes, scale: size, paint: { fill: p.fill, stroke: p.stroke, width: p.strokeWidth, opacity: p.opacity, join: 'round' } }]
}

function lottieFrom(frames: SceneNode[][], doc: PosterDoc, motion: MotionSettings): string {
  const { w, h } = canvasSize(doc.canvas)
  const count = frames.length
  const total = frameCount(motion)
  const time = (i: number) => r2((i / count) * total)
  const assets: Json[] = []
  const shared = new Map<string, string>()
  /** Artwork may sit left of or above 0, so shared comps leave room on every side. */
  const reach = Math.max(w, h) * 2

  const layer = (extra: Json, ks: Json = {}): Json => ({
    ddd: 0, sr: 1, ao: 0, bm: 0, st: 0, ip: 0, op: total, nm: 'Layer', ...extra,
    ks: { o: still(100), r: still(0), p: still([0, 0, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]), ...ks },
  })

  const paints = (p: Paint, scale: number): Json[] => {
    const out: Json[] = []
    const o = still(r2((p.opacity ?? 1) * 100))
    if (p.stroke && p.stroke !== 'none') {
      const dash = p.dash?.length
        ? { d: [...p.dash.map((v, i) => ({ n: i % 2 ? 'g' : 'd', nm: `d${i}`, v: still(r2(v * scale)) })), { n: 'o', nm: 'offset', v: still(r2((p.dashOffset ?? 0) * scale)) }] }
        : {}
      out.push({
        ty: 'st', nm: 'Stroke', c: still(rgb(p.stroke)), o, w: still(r2((p.width ?? 1) * scale)), ml: 10,
        lc: { butt: 1, round: 2, square: 3 }[p.cap ?? 'butt'], lj: { miter: 1, round: 2, bevel: 3 }[p.join ?? 'miter'], ...dash,
      })
    }
    if (p.gradient) {
      const { kind, from, to, stops } = p.gradient
      out.push({
        ty: 'gf', nm: 'Gradient', o, r: p.evenodd ? 2 : 1, t: kind === 'linear' ? 1 : 2, s: still(from.map(r2)), e: still(to.map(r2)), h: still(0), a: still(0),
        g: { p: stops.length, k: still([...stops.flatMap(([at, hex]) => [at, ...rgb(hex).slice(0, 3)]), ...(stops.some((x) => x[2] < 1) ? stops.flatMap((x) => [x[0], x[2]]) : [])]) },
      })
    } else if (p.fill && p.fill !== 'none') out.push({ ty: 'fl', nm: 'Fill', c: still(rgb(p.fill)), o, r: p.evenodd ? 2 : 1 })
    return out
  }
  const group = (shapes: Json[], paint: Paint, scale: number): Json => ({
    ty: 'gr', nm: 'Shape',
    it: [...shapes, ...paints(paint, scale), { ty: 'tr', p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100) }],
  })
  const fixed = (shapes: Bezier[]): Json[] => shapes.map((k) => asCircle(k) ?? { ty: 'sh', ks: still(k) })

  const keyframes = (values: unknown[], jump: boolean[]) => {
    const list: Json[] = values.map((s, i) => (jump[i] ? { t: time(i), s, h: 1 } : { t: time(i), s, ...LINEAR }))
    list.push({ t: total, s: values[motion.loop ? 0 : count - 1] })
    return { a: 1, k: list }
  }

  /** Paths whose points line up from frame to frame can move smoothly. */
  const morph = (all: Bezier[][]): Json[] | null => {
    if (!all[0].length || !same(all, (f) => f.map((b) => `${b.v.length}${b.c}`).join())) return null
    return all[0].map((_, index) => {
      const list = all.map((f) => f[index])
      if (same(list, (b) => JSON.stringify(b))) return { ty: 'sh', ks: still(list[0]) }
      const jump = jumps((a, b) => list[a].v.reduce((most, [x, y], i) => Math.max(most, Math.hypot(x - list[b].v[i][0], y - list[b].v[i][1])), 0), count)
      return { ty: 'sh', ks: keyframes(list.map((b) => [b]), jump) }
    })
  }

  /** Turns the matrix into position, turn and size. Null if it also shears. */
  const settle = (list: Pose[], outer: Matrix): Json | null => {
    const parts = list.map((x) => {
      const m = multiply(outer, x.matrix)
      const sx = Math.hypot(m[0], m[1])
      const det = m[0] * m[3] - m[1] * m[2]
      if (sx < 1e-6 || Math.abs(m[0] * m[2] + m[1] * m[3]) > sx * 0.002 * (Math.abs(det) / sx + 1e-6)) return null
      return { p: [r2(m[4]), r2(m[5]), 0], r: (Math.atan2(m[1], m[0]) * 180) / Math.PI, s: [sx * 100, (det / sx) * 100, 100], o: x.opacity * 100 }
    })
    if (parts.some((x) => !x)) return null
    const good = parts as NonNullable<(typeof parts)[number]>[]
    // Unwind angles, so 359° to 1° is a small step on.
    for (let i = 1; i < good.length; i++) good[i].r += Math.round((good[i - 1].r - good[i].r) / 360) * 360
    const turn = good[good.length - 1].r - good[0].r
    const jump = jumps(poseDistance(list), count)
    const key = (pick: (x: (typeof good)[number]) => number[]) =>
      same(good, (x) => pick(x).join()) ? null : keyframes(good.map(pick), jump)
    const r = key((x) => [Number(x.r.toFixed(3))])
    if (r && motion.loop) {
      // Finish a full spin at 360° rather than rewinding to 0.
      const end = good[0].r + Math.round((turn + turn / Math.max(1, count - 1)) / 360) * 360
      ;(r.k[r.k.length - 1] as { s: number[] }).s = [Number(end.toFixed(3))]
    }
    const [first] = good
    return {
      p: key((x) => x.p) ?? still(first.p), r: r ?? still(Number(first.r.toFixed(3))),
      s: key((x) => x.s.map((n) => Number(n.toFixed(3)))) ?? still(first.s), o: key((x) => [r2(x.o)]) ?? still(first.o),
    }
  }

  /** Builds layers bottom first. `window` limits them to part of the loop. */
  const build = (columns: SceneNode[][], outer: Matrix, window: Json): Json[] => {
    const out: Json[] = []
    let open: Json[] | null = null
    // Unmoving art gathers in one layer. Within a layer the first shape is on top.
    const add = (shapes: Json[]) => {
      if (!shapes.length) return
      if (!open) out.push(layer({ ty: 4, nm: 'Shapes', shapes: (open = []), ...window }))
      open!.unshift(...shapes)
    }
    const push = (...layers: Json[]) => {
      open = null
      out.push(...layers)
    }
    const flip = (column: SceneNode[][]) => {
      for (const { from, to } of runsOf(column.map(keyOf))) push(...build([column[from]], outer, { ip: time(from), op: to < count ? time(to) : total }))
    }
    /** Clips, group opacity and blends apply to a whole nested composition. */
    const nest = (children: SceneNode[][], m: Matrix, options: Json, ks: Json = {}) => {
      const id = `comp${assets.length}`
      const asset: Json = { id, nm: id }
      assets.push(asset)
      asset.layers = build(children, m, {}).reverse().map((x, ind) => ({ ...x, ind: ind + 1 }))
      push(layer({ ty: 0, nm: 'Group', refId: id, w, h, ...options, ...window }, ks))
    }

    if (columns.length > 1 && !same(columns, (x) => x.length)) {
      flip(columns)
      return out
    }
    let waiting = -1
    const settleFlips = (end: number) => {
      if (waiting >= 0) flip(columns.map((x) => x.slice(waiting, end)))
      waiting = -1
    }
    for (let i = 0; i < columns[0].length; i++) {
      const column = columns.map((x) => x[i])
      const first = column[0]
      const steady = column.length === 1 || same(column, keyOf)
      if (first.k === 'finish' || first.k === 'glyphs') continue
      if (steady) settleFlips(i)
      if (steady && first.k === 'use') {
        push(...build([first.children], multiply(outer, first.matrix), window))
        continue
      }
      if (first.k === 'group') {
        const groups = column.filter((n) => n.k === 'group')
        const alike = groups.length === column.length
        const { matrix = IDENTITY, opacity = 1, blend = 'normal', clip } = first.options
        if (alike && same(groups, (n) => `${n.options.matrix}|${n.options.opacity}|${n.options.blend}`)) {
          const m = multiply(outer, matrix)
          const children = steady ? [first.children] : groups.map((n) => n.children)
          settleFlips(i)
          if (!clip && opacity >= 1 && blend === 'normal') {
            push(...build(children, m, window))
            continue
          }
          const ks = opacity < 1 ? { o: still(r2(opacity * 100)) } : {}
          if (!clip) {
            nest(children, m, { bm: BLEND[blend] }, ks)
            continue
          }
          const shapes = groups.map((n) => beziers(segsOf(n.options.clip!), m, true))
          const paths = same(groups, (n) => n.options.clip) ? shapes[0].map((k): Json => ({ ks: still(k) })) : morph(shapes)
          if (paths) {
            // Holes in a brand shape run the other way round; they are cut out instead of added.
            const list = paths.map((x, q) => ({
              inv: false, mode: isHole(shapes[0], q) ? 's' : 'a', pt: x.ks, o: still(100), x: still(0), nm: 'Clip',
            }))
            nest(children, m, { bm: BLEND[blend], hasMask: true, masksProperties: list }, ks)
            continue
          }
        }
      }
      if (steady) {
        add(artOf(first, outer).filter((a) => a.shapes.length).map((a) => group(fixed(a.shapes), a.paint, a.scale)))
        continue
      }
      if (first.k === 'path' && column.every((n) => n.k === 'path') && same(column as (typeof first)[], (n) => JSON.stringify(n.paint))) {
        const arts = column.map((n) => artOf(n, outer)[0])
        const paths = morph(arts.map((a) => a.shapes))
        if (paths) {
          settleFlips(i)
          add([group(paths, arts[0].paint, arts[0].scale)])
          continue
        }
      }
      const pose = poses(column)
      if (pose) {
        const blend = first.k === 'group' ? BLEND[first.options.blend ?? 'normal'] : 0
        const ks = settle(pose.list, outer)
        if (ks) {
          settleFlips(i)
          // The same words or mark moving in many places are stored once.
          const key = keyOf(pose.still)
          const inner = shared.has(key) || first.k === 'text' ? [] : build([[pose.still]], IDENTITY, {})
          if (inner.length === 1 && inner[0].ty === 4) push({ ...inner[0], ...window, bm: blend, ks: { ...(inner[0].ks as Json), ...ks } })
          else {
            let id = shared.get(key)
            if (!id) {
              const layers = build([[pose.still]], translate(reach, reach), {}).reverse().map((x, ind) => ({ ...x, ind: ind + 1 }))
              shared.set(key, (id = `comp${assets.length}`))
              assets.push({ id, nm: id, layers })
            }
            push(layer({ ty: 0, nm: 'Moving group', refId: id, w: reach * 2, h: reach * 2, bm: blend, ...window }, { ...ks, a: still([reach, reach, 0]) }))
          }
          continue
        }
      }
      if (waiting < 0) waiting = i
    }
    settleFlips(columns[0].length)
    return out
  }

  const layers = build(frames, IDENTITY, {}).reverse().map((x, ind) => ({ ...x, ind: ind + 1 }))
  return JSON.stringify({
    v: '5.9.0', fr: motion.fps, ip: 0, op: total, w, h, nm: 'Procedural Studio', ddd: 0, assets, layers, markers: [],
  })
}

export const lottieJson = (doc: PosterDoc, asset: Asset | null, motion: MotionSettings, progress: Progress, breathe: Breathe) =>
  fitted(doc, asset, motion, progress, breathe, (frames) => lottieFrom(frames, doc, motion))
