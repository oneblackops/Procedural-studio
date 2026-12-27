import { mixHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import type { Pt } from '../../lib/types'
import { readableOn } from '../../poster/colors'
import { fontOf, FONTS, measure } from '../../poster/text'
import { ui, type Effect, type Rect, type RenderEnv } from '../../poster/types'
import { draftControls, draftDefaults, DRAFTS, isDraft, renderDraft, type DraftParams } from './drafting'
import { Batch, box, dot, mod, plus, polyline, sparkle, TAU, flowAround } from './shared'

export interface GridParams extends DraftParams {
  geometry: string; cols: number; rows: number; vanishX: number; vanishY: number; spacing: number; phase: number
  weight: number; dash: number; lineOpacity: number; accentLines: boolean
  fill: number; fillOpacity: number; gap: number; corner: number
  node: string; nodeShare: number; nodeSize: number; tags: boolean; tagSize: number
  tagMode: string; tagCount: number; tagSpread: number; tagMargin: number; tagCols: number; tagGap: number; tagAcross: string; tagDown: string
  /** x, y pairs placed by hand, -1 where the badge keeps its place on the edge. */
  tagPoints: number[]
}
type P = GridParams

const c = ui<P>()
const is = (...ids: string[]) => (p: P) => ids.includes(p.geometry)
/** The original geometries share columns, rows, cells and nodes. */
const cellular = (p: P) => !isDraft(p)
const tagged = (...modes: string[]) => (p: P) => p.tags && (!modes.length || modes.includes(p.tagMode))
/** One phase cycle advances this many cells, and random picks repeat at the same interval, so it loops. */
const periodOf = (p: P) => (p.geometry === 'golden' ? 4 : 8)

interface Node { at: Pt; key: [number, number]; size: number; inCell?: boolean }
interface Cell { points: Pt[]; key: [number, number]; round?: Rect }
interface Mesh { lines: Pt[][]; nodes: Node[]; cells: Cell[] }

/** Shared by the geometries that recede: a lattice of rays crossing rings. */
function lattice(
  mesh: Mesh, across: number, first: number, last: number, closed: boolean, at: (i: number, j: number) => Pt, size: (j: number) => number,
) {
  const n = closed ? across : across - 1
  for (let j = first; j <= last; j++) {
    mesh.lines.push(Array.from({ length: n + 1 }, (_, i) => at(i, j)))
    for (let i = 0; i < across; i++) mesh.nodes.push({ at: at(i, j), key: [i, j], size: size(j) })
    if (j < last) for (let i = 0; i < n; i++) mesh.cells.push({ points: [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], key: [i, j] })
  }
  for (let i = 0; i < across; i++) mesh.lines.push(Array.from({ length: last - first + 1 }, (_, j) => at(i, first + j)))
}

function build(env: RenderEnv, p: P): Mesh {
  const { W, H, U, seed } = env
  const mesh: Mesh = { lines: [], nodes: [], cells: [] }
  const [vx, vy] = [W * p.vanishX, H * p.vanishY]
  const move = p.phase * periodOf(p)
  // Whole steps relabel cells, so only the remainder has to be drawn.
  const whole = Math.floor(move)
  const part = move - whole

  if (p.geometry === 'one-point') {
    // Points around the page edge, walked clockwise, each heading for the vanishing point.
    const [nx, ny] = [p.cols, Math.max(1, Math.round((p.cols * H) / W))]
    const rim: Pt[] = []
    for (let i = 0; i < nx; i++) rim.push([(W * i) / nx, 0])
    for (let i = 0; i < ny; i++) rim.push([W, (H * i) / ny])
    for (let i = 0; i < nx; i++) rim.push([W - (W * i) / nx, H])
    for (let i = 0; i < ny; i++) rim.push([0, H - (H * i) / ny])
    const depth = (j: number) => 1 - 1 / (1 + Math.max(0, j - part) * p.spacing)
    const at = (i: number, j: number): Pt => {
      const [x, y] = rim[i % rim.length]
      const t = depth(j)
      return [x + (vx - x) * t, y + (vy - y) * t]
    }
    lattice(mesh, rim.length, 0, p.rows, true, at, (j) => 1 - depth(j))
    mesh.nodes.forEach((n) => (n.key[1] += whole))
    mesh.cells.forEach((n) => (n.key[1] += whole))
  } else if (p.geometry === 'two-point') {
    const reach = Math.max(vx, W - vx) + W * 0.35
    const up = Math.max(vy, H - vy) * 1.7
    for (const side of [-1, 1]) {
      const depth = (j: number) => 1 - 1 / (1 + Math.max(0, j - part) * p.spacing)
      const at = (i: number, j: number): Pt => {
        const t = depth(j)
        return [vx + side * reach * t, vy + (((i / p.cols) * 2 - 1) * up) * (1 - t)]
      }
      const wall: Mesh = { lines: [], nodes: [], cells: [] }
      lattice(wall, p.cols + 1, 0, p.rows, false, at, (j) => 1 - depth(j))
      for (const list of [wall.nodes, wall.cells]) list.forEach((n) => (n.key = [n.key[0] + side * 50, n.key[1] + whole]))
      mesh.lines.push(...wall.lines)
      mesh.nodes.push(...wall.nodes)
      mesh.cells.push(...wall.cells)
    }
  } else if (p.geometry === 'polar') {
    const reach = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x - vx, y - vy)))
    const steps = p.cols * Math.max(1, Math.round(72 / p.cols))
    const radius = (j: number) => Math.max(0, ((j + part - 1) / p.rows) * reach)
    const spoke = (i: number, r: number, n: number): Pt => [vx + Math.cos((i / n) * TAU) * r, vy + Math.sin((i / n) * TAU) * r]
    for (let j = 0; j <= p.rows + 1; j++) {
      mesh.lines.push(Array.from({ length: steps + 1 }, (_, i) => spoke(i, radius(j), steps)))
      const arc = steps / p.cols
      for (let i = 0; i < p.cols; i++) {
        mesh.nodes.push({ at: spoke(i, radius(j), p.cols), key: [i, j - whole], size: 1 })
        const inner = Array.from({ length: arc + 1 }, (_, k) => spoke(i * arc + k, radius(j), steps))
        const outer = Array.from({ length: arc + 1 }, (_, k) => spoke(i * arc + arc - k, radius(j + 1), steps))
        mesh.cells.push({ points: [...inner, ...outer], key: [i, j - whole] })
      }
    }
    for (let i = 0; i < p.cols; i++) mesh.lines.push([spoke(i, 0, p.cols), spoke(i, reach * 1.05, p.cols)])
  } else if (p.geometry === 'isometric') {
    const size = W / p.cols / 0.866
    const [a, b]: [Pt, Pt] = [[0.866 * size, size / 2], [-0.866 * size, size / 2]]
    const n = Math.ceil((W + H) / size) + 2
    const at = (i: number, j: number): Pt => [vx + a[0] * i + b[0] * j, vy + a[1] * (i + part) + b[1] * (j + part)]
    const near = ([x, y]: Pt) => x > -size && x < W + size && y > -size && y < H + size
    for (let i = -n; i <= n; i++) {
      mesh.lines.push([at(i, -n), at(i, n)], [at(-n, i), at(n, i)])
      const x = vx + 0.866 * size * i
      if (x > -size && x < W + size) mesh.lines.push([[x, -size], [x, H + size]])
      for (let j = -n; j <= n; j++) {
        if (!near(at(i, j))) continue
        const key: [number, number] = [i - whole, j - whole]
        mesh.nodes.push({ at: at(i, j), key, size: 1 })
        mesh.cells.push({ points: [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], key })
      }
    }
  } else if (p.geometry === 'golden') {
    // Each square is the last one turned a quarter and shrunk by the golden ratio about one pole.
    const phi = (1 + Math.sqrt(5)) / 2
    const pole = phi / (1 + phi ** -2)
    const base = Math.min(W / phi, H) * 0.92
    const at = (x: number, y: number, k: number): Pt => {
      const r = Math.hypot(x - pole, y - pole / phi) * base * phi ** -k
      const angle = Math.atan2(y - pole / phi, x - pole) + (k * Math.PI) / 2
      return [vx + Math.cos(angle) * r, vy + Math.sin(angle) * r]
    }
    const arcs = Math.min(12, p.rows)
    for (let i = -7; i <= p.cols; i++) {
      const k = i - part
      const key: [number, number] = [0, i + whole]
      const square: Pt[] = [at(0, 0, k), at(1, 0, k), at(1, 1, k), at(0, 1, k)]
      mesh.lines.push([...square, square[0]])
      mesh.cells.push({ points: square, key })
      square.forEach((corner, q) => mesh.nodes.push({ at: corner, key: [q, i + whole], size: Math.min(1, phi ** (-k / 2)) }))
      for (let a = 1; a <= arcs; a++) {
        const r = a / arcs
        mesh.lines.push(Array.from({ length: 25 }, (_, q) => {
          const t = (q / 24) * (Math.PI / 2)
          return at(1 - Math.cos(t) * r, 1 - Math.sin(t) * r, k)
        }))
      }
    }
  } else if (p.geometry === 'bento') {
    const rng = createRng(hashSeed(seed, 23))
    const m = U * 0.06
    const [cw, ch] = [(W - m * 2) / p.cols, (H - m * 2) / p.rows]
    const taken = new Set<number>()
    const free = (x: number, y: number) => x < p.cols && y < p.rows && !taken.has(y * p.cols + x)
    for (let y = 0; y < p.rows; y++) {
      for (let x = 0; x < p.cols; x++) {
        if (!free(x, y)) continue
        let [w, h] = [1, 1]
        const [wantW, wantH] = [1 + Math.floor(rng() * 3), 1 + Math.floor(rng() * 2.6)]
        while (w < wantW && free(x + w, y)) w++
        while (h < wantH && Array.from({ length: w }, (_, i) => free(x + i, y + h)).every(Boolean)) h++
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken.add((y + j) * p.cols + x + i)
        const breathe = 1 + Math.sin((p.phase + rng()) * TAU) * (p.phase % 1 ? 0.5 : 0)
        const g = (p.gap * Math.min(cw, ch) * breathe) / 2
        const r = { x: m + x * cw + g, y: m + y * ch + g, w: w * cw - g * 2, h: h * ch - g * 2 }
        const points: Pt[] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]
        mesh.cells.push({ points, key: [x, y], round: r })
        mesh.nodes.push({ at: [r.x + r.w / 2, r.y + r.h / 2], key: [x, y], size: 1.6, inCell: true })
      }
    }
  } else {
    const [cw, ch] = [W / p.cols, H / p.rows]
    for (let i = 0; i <= p.cols; i++) mesh.lines.push([[i * cw, 0], [i * cw, H]])
    for (let j = 0; j <= p.rows + 1; j++) {
      const y = (j + part - 1) * ch
      mesh.lines.push([[0, y], [W, y]])
      for (let i = 0; i <= p.cols; i++) {
        mesh.nodes.push({ at: [i * cw, y], key: [i, j - whole], size: 1 })
        if (i < p.cols) mesh.cells.push({ points: [[i * cw, y], [(i + 1) * cw, y], [(i + 1) * cw, y + ch], [i * cw, y + ch]], key: [i, j - whole] })
      }
    }
  }
  return mesh
}

/** Short steps give straight lines somewhere to bend. */
function finely(env: RenderEnv, points: Pt[], closed = false): Pt[] {
  const out: Pt[] = []
  const ring = closed ? [...points, points[0]] : points
  ring.forEach((b, i) => {
    if (!i) return void out.push(b)
    const a = ring[i - 1]
    const n = Math.min(160, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (env.U * 0.012))))
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  })
  return out
}

const TAG_FONT = fontOf({ font: 'mono', weight: 400, italic: false }, true)

/** Where each badge goes. Also tells the drag handles where to sit. */
export function badgeRects({ W, H, U, seed, text, textRect }: Pick<RenderEnv, 'W' | 'H' | 'U' | 'seed' | 'text' | 'textRect'>, p: P) {
  const words = text.tags.split('\n').map((t) => t.trim()).filter(Boolean)
  const size = U * 0.021 * p.tagSize
  const h = size * 2.5
  // More badges than words go round the list again.
  const items = Array.from({ length: words.length ? p.tagCount : 0 }, (_, i) => {
    const label = words[i % words.length]
    return { label, w: h * 1.1 + measure(label, TAG_FONT, size) + size * 2.8, h }
  })
  const m = p.tagMargin * U
  const rects: (Rect & { label: string })[] = []

  if (p.tagMode === 'aligned') {
    const cols = Math.min(p.tagCols, items.length)
    const gap = p.tagGap * U
    const widths = Array.from({ length: cols }, (_, q) => Math.max(...items.filter((_, i) => i % cols === q).map((x) => x.w)))
    const total = { w: widths.reduce((a, b) => a + b, gap * (cols - 1)), h: Math.ceil(items.length / cols) * (h + gap) - gap }
    const x0 = { left: m, center: (W - total.w) / 2, right: W - m - total.w }[p.tagAcross]!
    const y0 = { top: m, middle: (H - total.h) / 2, bottom: H - m - total.h }[p.tagDown]!
    items.forEach((item, i) => {
      const col = i % cols
      const x = x0 + widths.slice(0, col).reduce((a, b) => a + b + gap, 0)
      const slack = widths[col] - item.w
      rects.push({ ...item, x: x + { left: 0, center: slack / 2, right: slack }[p.tagAcross]!, y: y0 + Math.floor(i / cols) * (h + gap) })
    })
  } else if (p.tagMode === 'edge') {
    // Spaced evenly round the margin, starting from the top left, until dragged elsewhere.
    items.forEach((item, i) => {
      const [across, down] = [Math.max(0, W - m * 2 - item.w), Math.max(0, H - m * 2 - h)]
      let along = (i / items.length) * (across + down) * 2
      let [x, y] = [0, 0]
      if (along <= across) x = along
      else if ((along -= across) <= down) [x, y] = [across, along]
      else if ((along -= down) <= across) [x, y] = [across - along, down]
      else y = down - (along - across)
      const [px, py] = [p.tagPoints[i * 2] ?? -1, p.tagPoints[i * 2 + 1] ?? -1]
      const placed = px >= 0 && py >= 0
      rects.push({
        ...item,
        x: placed ? Math.min(Math.max(0, W - item.w), Math.max(0, px * W - item.w / 2)) : m + x,
        y: placed ? Math.min(Math.max(0, H - h), Math.max(0, py * H - h / 2)) : m + y,
      })
    })
  } else {
    const rng = createRng(hashSeed(seed, 21))
    const taken: Rect[] = textRect ? [textRect] : []
    // Tighter scatters let badges sit closer, so they still all fit.
    const air = U * 0.03 * Math.max(0.3, p.tagSpread)
    for (const item of items) {
      const [roomX, roomY] = [Math.max(0, W - item.w - m * 2), Math.max(0, H - h - m * 2)]
      for (let tries = 0; tries < 80; tries++) {
        const x = m + (0.5 + (rng() - 0.5) * p.tagSpread) * roomX
        const y = m + (0.5 + (rng() - 0.5) * p.tagSpread) * roomY
        if (taken.some((o) => x < o.x + o.w + air && o.x < x + item.w + air && y < o.y + o.h + air && o.y < y + h + air)) continue
        const rect = { ...item, x, y }
        taken.push(rect)
        rects.push(rect)
        break
      }
    }
  }
  return { size, rects }
}

export const grid: Effect<P> = {
  label: 'Modular grid',
  vector: true,
  defaults: {
    geometry: 'one-point', cols: 2, rows: 12, vanishX: 0.8, vanishY: 0.96, spacing: 0.22, phase: 0,
    weight: 1.3, dash: 0, lineOpacity: 0.35, accentLines: false,
    fill: 0, fillOpacity: 1, gap: 0.12, corner: 0,
    node: 'sparkle', nodeShare: 0.18, nodeSize: 1, tags: true, tagSize: 1,
    tagMode: 'scatter', tagCount: 4, tagSpread: 1, tagMargin: 0.05, tagCols: 2, tagGap: 0.02, tagAcross: 'left', tagDown: 'top', tagPoints: [],
    ...draftDefaults,
  },
  layout: { style: 'banner', align: 'left', position: 'bottom' },
  usesTags: true,
  tiles: true,
  repels: true,
  controls: [
    c.choice('geometry', 'Grid type', {
      'one-point': '1-point', 'two-point': '2-point', isometric: 'Isometric', polar: 'Polar', orthogonal: 'Orthogonal', golden: 'Golden', bento: 'Bento',
      ...DRAFTS,
    }, 2),
    ...draftControls(),
    c.slider('cols', 'Columns', 1, 24, 1, cellular),
    c.slider('rows', 'Rows', 1, 40, 1, cellular),
    c.slider('spacing', 'Depth spacing', 0.05, 0.8, 0.01, is('one-point', 'two-point')),
    c.slider('vanishX', 'Vanishing point X', 0, 1, 0.01, (p) => cellular(p) && !is('orthogonal', 'bento')(p)),
    c.slider('vanishY', 'Vanishing point Y', 0, 1, 0.01, (p) => cellular(p) && !is('orthogonal', 'bento')(p)),
    c.cycle('phase', 'Drift', cellular),
    c.heading('Lines', cellular),
    c.slider('weight', 'Line weight', 0, 12, 0.1, cellular),
    c.slider('dash', 'Dash length', 0, 60, 1, cellular),
    c.slider('lineOpacity', 'Line strength', 0, 1, 0.05, cellular),
    c.toggle('accentLines', 'Accent colour lines', cellular),
    c.heading('Cells', cellular),
    c.slider('fill', 'Filled cells', 0, 1, 0.01, cellular),
    c.slider('fillOpacity', 'Fill strength', 0.05, 1, 0.05, (p) => cellular(p) && p.fill > 0),
    c.slider('gap', 'Cell gap', 0, 0.6, 0.01, is('bento')),
    c.slider('corner', 'Cell corners', 0, 1, 0.05, is('bento')),
    c.heading('Nodes', cellular),
    c.choice('node', 'Node shape', { none: 'None', dot: 'Dots', cross: 'Crosses', sparkle: 'Sparkles', number: 'Numbers', brand: 'Brand' }, 3, cellular),
    c.slider('nodeShare', 'Node amount', 0, 1, 0.01, (p) => cellular(p) && p.node !== 'none'),
    c.slider('nodeSize', 'Node size', 0.3, 8, 0.1, (p) => cellular(p) && p.node !== 'none'),
    c.heading('Badges'),
    c.toggle('tags', 'Technical badges'),
    c.choice('tagMode', 'Badge placement', { scatter: 'Random scatter', aligned: 'Aligned grid', edge: 'Manual / edge' }, 2, tagged()),
    c.slider('tagCount', 'Badge count', 1, 16, 1, tagged()),
    c.slider('tagSize', 'Badge size', 0.6, 2, 0.05, tagged()),
    c.slider('tagMargin', 'Margin', 0, 0.3, 0.005, tagged()),
    c.slider('tagSpread', 'Scatter spread', 0.1, 1, 0.01, tagged('scatter')),
    c.choice('tagAcross', 'Badges across', { left: 'Left', center: 'Center', right: 'Right' }, 3, tagged('aligned')),
    c.choice('tagDown', 'Badges down', { top: 'Top', middle: 'Middle', bottom: 'Bottom' }, 3, tagged('aligned')),
    c.slider('tagCols', 'Badge columns', 1, 6, 1, tagged('aligned')),
    c.slider('tagGap', 'Badge gap', 0, 0.15, 0.005, tagged('aligned')),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  showsBrand: (p) => cellular(p) && p.node === 'brand',
  ground: () => 'dark',
  render(env, p) {
    if (isDraft(p)) return renderDraft(env, p)
    const { s, W, H, U, pal, seed, tiling } = env
    const mesh = build(env, p)
    const roll = (salt: number, [i, j]: [number, number]) => hashSeed(seed, salt, i, mod(j, periodOf(p))) / 0x7fffffff
    const cellColor = (key: [number, number]) =>
      roll(24, key) >= p.fill ? null
      : p.geometry === 'golden' ? pal.colors[mod(key[1], 4) % pal.colors.length]
      : pal.colors[Math.floor(roll(25, key) * pal.colors.length)]
    if (p.fill > 0) {
      const cells = new Batch()
      for (const cell of mesh.cells) {
        const color = cellColor(cell.key)
        if (!color) continue
        if (cell.round && !env.repelling) {
          const { x, y, w, h } = cell.round
          s.rect(x, y, w, h, { fill: color, opacity: p.fillOpacity }, (Math.min(w, h) / 2) * p.corner)
        } else if (!env.repelling) cells.add(color, polyline(cell.points, true))
        else if (!cell.points.some((q) => env.blocked(...q))) cells.add(color, polyline(finely(env, cell.points, true).map((q) => env.push(...q)), true))
      }
      cells.draw(s, (fill) => ({ fill, opacity: p.fillOpacity }))
    }
    if (p.weight > 0 && p.lineOpacity > 0) {
      const dash = p.dash ? [p.dash, p.dash * 0.8] : undefined
      const paint = { stroke: p.accentLines ? pal.accent : pal.fg, width: (p.weight * U) / 1080, opacity: p.lineOpacity, dash }
      if (p.geometry === 'bento' && !env.repelling) {
        for (const { round: r } of mesh.cells) s.rect(r!.x, r!.y, r!.w, r!.h, paint, (Math.min(r!.w, r!.h) / 2) * p.corner)
      } else {
        const closed = p.geometry === 'bento'
        const lines = closed ? mesh.cells.map((x) => x.points) : mesh.lines
        s.path((env.repelling ? lines.flatMap((x) => flowAround(env, finely(env, x, closed))) : lines).map((x) => polyline(x)).join(''), paint)
      }
    }
    const kind = tiling ? 'brand' : p.node
    if (kind === 'none') return
    const marks = new Batch()
    const quiet = mixHex(pal.ground, pal.fg, 0.55)
    for (const node of mesh.nodes) {
      if (roll(26, node.key) >= p.nodeShare || node.size < 0.1) continue
      const [x, y] = env.push(...node.at)
      const r = U * 0.011 * p.nodeSize * (0.35 + 0.65 * node.size)
      if (x < -r || y < -r || x > W + r || y > H + r) continue
      const pick = roll(27, node.key)
      const behind = node.inCell && p.fillOpacity > 0.5 ? cellColor(node.key) : null
      const color = behind ? readableOn(behind, pal.dark, pal.light) : pick < 0.35 ? quiet : pal.colors[Math.floor(pick * 40) % Math.min(3, pal.colors.length)]
      if (kind === 'brand') env.glyph(x, y, r * 5, color)
      else if (kind === 'number' && !env.hidden) {
        s.text(String(Math.floor(pick * 90) + 10), x, y + r * 0.7, { family: FONTS.mono.family, size: r * 2, weight: 500, fill: color, align: 'center' })
      } else marks.add(color, kind === 'dot' || kind === 'number' ? dot(x, y, r * 0.6) : kind === 'cross' ? plus(x, y, r, 0.14) : sparkle(x, y, r))
    }
    marks.draw(s)
  },
  overlay(env, p) {
    if (!p.tags || env.hidden) return
    const { s, U, pal } = env
    const { size, rects } = badgeRects(env, p)
    const chip = pal.colors[1] ?? pal.accent
    for (const { x, y, w, h, label } of rects) {
      s.rect(x, y, w, h, { fill: mixHex(pal.ground, pal.fg, 0.07), stroke: mixHex(pal.ground, pal.fg, 0.28), width: U * 0.001 })
      s.path(box(x + h * 0.55, y + h / 2, h / 2), { fill: chip })
      s.circle(x + h * 0.55, y + h / 2, h * 0.16, { fill: readableOn(chip, pal.dark, pal.light) })
      s.text(label, x + h * 1.1 + size * 1.4, y + h / 2 + size * 0.34, { family: FONTS.mono.family, size, weight: 400, fill: pal.fg, align: 'left' })
    }
  },
}
