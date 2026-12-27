import { mixHex, multiplyHex, hexChannels, rgbToHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import { multiply, rotate, translate } from '../../lib/geometry'
import type { Pt } from '../../lib/types'
import { pickColor } from '../../poster/colors'
import { drawText, fontOf, layoutText, placeBlock } from '../../poster/text'
import { ui, type Effect, type RenderEnv } from '../../poster/types'
import { Batch, dealer, mod, polyline } from './shared'

interface P {
  cols: number; rows: number; spacing: string; irregular: number; width: number; widthMix: number; taper: number
  weave: string; blend: string; edge: number; coloring: string; slideX: number; slideY: number
  cutout: boolean; cutW: number; cutH: number; wordmark: boolean
}

const c = ui<P>()
const cut = (p: P) => p.cutout
/** Plain text sits in an opening in the cloth, unless a large brand mark takes the middle. */
const opens = (env: Pick<RenderEnv, 'asset' | 'brand' | 'text'>, p: P) => p.cutout && env.text.style === 'free' && !(env.asset && (env.brand.drive === 'hero' || env.brand.drive === 'repel'))

interface Band { at: number; half: number; index: number }

/** Bands along one axis. They tile with period `size`, so sliding one whole period loops. */
function bands(count: number, size: number, slide: number, p: P, seed: number): Band[] {
  const rng = createRng(seed)
  const steps = Array.from({ length: count }, (_, i) => {
    if (p.spacing === 'rhythm') return 1 + p.irregular * [1.6, 0, 0, 0.7, 0][i % 5]
    return p.spacing === 'random' ? 1 + p.irregular * (rng() * 2.4 - 0.7) : 1
  })
  const total = steps.reduce((a, b) => a + b, 0)
  let edge = 0
  const base = steps.map((step, index) => {
    const w = (step / total) * size
    const at = edge + w / 2
    edge += w
    return { at, half: Math.max(1, (Math.min(w, size / count) / 2) * p.width * (1 - p.widthMix * rng() * 0.85)), index }
  })
  const out: Band[] = []
  for (const shift of [-1, 0, 1]) {
    for (const b of base) {
      const at = b.at + (shift + mod(slide, 1)) * size
      if (at + b.half * 1.5 > 0 && at - b.half * 1.5 < size) out.push({ ...b, at })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

const over: Record<string, (i: number, j: number) => boolean> = {
  simple: () => true,
  basket: (i, j) => (i + j) % 2 === 0,
  twill: (i, j) => mod(i - j, 4) < 2,
  offset: (i, j) => (Math.floor(i / 2) + j) % 2 === 0,
  diagonal: (i, j) => (i + j) % 2 === 0,
}

function mix(top: string, under: string, blend: string) {
  if (blend === 'multiply') return multiplyHex(top, under)
  if (blend === 'mix') return mixHex(top, under, 0.5)
  if (blend === 'none') return top
  const [a, b] = [hexChannels(top), hexChannels(under)]
  const [r, g, l] = a.map((v, i) => (blend === 'screen' ? 255 - ((255 - v) * (255 - b[i])) / 255 : Math.abs(v - b[i])))
  return rgbToHex(r, g, l)
}

/** Snapped to the bands at rest, so the opening sits neatly in the pattern and stays put while they move. */
function opening(env: RenderEnv, p: P) {
  const snap = (value: number, list: Band[], side: number) =>
    list.reduce((best, b) => {
      const edge = b.at + side * b.half
      return Math.abs(edge - value) < Math.abs(best - value) ? edge : best
    }, Infinity)
  const { W, H, seed } = env
  const [xs, ys] = [bands(p.cols, W, 0, p, hashSeed(seed, 62)), bands(p.rows, H, 0, p, hashSeed(seed, 63))]
  const side = (lo: number, hi: number, list: Band[]): Pt => {
    if (p.weave === 'diagonal') return [lo, hi]
    const [a, b] = [snap(lo, list, 1), snap(hi, list, -1)]
    return b - a > (hi - lo) * 0.5 ? [a, b] : [lo, hi]
  }
  const [left, top] = placeBlock(env, W * p.cutW, H * p.cutH)
  const [cx, cy] = [left + (W * p.cutW) / 2, top + (H * p.cutH) / 2]
  const [x0, x1] = side(cx - (W * p.cutW) / 2, cx + (W * p.cutW) / 2, xs)
  const [y0, y1] = side(cy - (H * p.cutH) / 2, cy + (H * p.cutH) / 2, ys)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const woven: Effect<P> = {
  label: 'Woven plaid',
  vector: true,
  defaults: {
    cols: 8, rows: 10, spacing: 'even', irregular: 0.6, width: 0.27, widthMix: 0, taper: 0,
    weave: 'simple', blend: 'multiply', edge: 0, coloring: 'segments', slideX: 0, slideY: 0,
    cutout: true, cutW: 0.62, cutH: 0.2, wordmark: true,
  },
  layout: { style: 'free', align: 'center', position: 'middle' },
  holdsText: opens,
  controls: [
    c.slider('cols', 'Vertical bands', 1, 30),
    c.slider('rows', 'Horizontal bands', 1, 30),
    c.choice('spacing', 'Spacing', { even: 'Even', rhythm: 'Rhythmic', random: 'Random' }),
    c.slider('irregular', 'Spacing contrast', 0, 1, 0.05, (p) => p.spacing !== 'even'),
    c.slider('width', 'Ribbon width', 0.04, 1, 0.01),
    c.slider('widthMix', 'Mixed widths', 0, 1, 0.05),
    c.slider('taper', 'Taper', 0, 0.9, 0.05),
    c.heading('Weave'),
    c.choice('weave', 'Weave style', { simple: 'Simple', basket: 'Over/under', twill: 'Twill', offset: 'Offset', diagonal: 'Diagonal' }, 3),
    c.choice('blend', 'Crossing blend', { multiply: 'Multiply', none: 'Solid', mix: 'Mix', screen: 'Screen', difference: 'Difference' }, 3),
    c.slider('edge', 'Gap under crossings', 0, 0.5, 0.01, (p) => p.weave !== 'simple'),
    c.choice('coloring', 'Band colour', { segments: 'Changing', bands: 'One per band' }),
    c.cycle('slideX', 'Slide across'),
    c.cycle('slideY', 'Slide down'),
    c.heading('Cutout for plain text'),
    c.toggle('cutout', 'Open the weave'),
    c.slider('cutW', 'Cutout width', 0.1, 1, 0.01, cut),
    c.slider('cutH', 'Cutout height', 0.05, 1, 0.01, cut),
    c.toggle('wordmark', 'Headline in cutout', cut),
  ],
  motion: [
    { target: 'p:slideX', curve: 'linear', amount: 1, rate: 1 },
    { target: 'p:slideY', curve: 'linear', amount: -1, rate: 1 },
  ],
  ground: () => 'light',
  render(env, p) {
    const { s, W, H, pal, seed } = env
    const diagonal = p.weave === 'diagonal'
    // Turned 45°, the weave needs a square big enough to cover the corners.
    const [w, h] = diagonal ? [(W + H) * 0.72, (W + H) * 0.72] : [W, H]
    const xs = bands(p.cols, w, p.slideX, p, hashSeed(seed, 62))
    const ys = bands(p.rows, h, p.slideY, p, hashSeed(seed, 63))
    const rng = createRng(hashSeed(seed, 61))
    const deal = (own: number, along: number) => {
      const next = dealer(pal.colors, rng)
      return Array.from({ length: own }, () => {
        const band = next()
        const piece = dealer(pal.colors, rng)
        return Array.from({ length: along }, () => (p.coloring === 'bands' ? band : piece()))
      })
    }
    const down = deal(p.cols, p.rows)
    const across = deal(p.rows, p.cols)
    // Taper narrows ribbons towards one end, alternating so the cloth stays balanced.
    const width = (b: Band, along: number, size: number) => {
      const t = Math.min(1.1, Math.max(-0.1, along / size))
      return b.half * (1 - p.taper * (b.index % 2 ? t : 1 - t))
    }
    const corner = (x: Band, y: Band, sx: number, sy: number): Pt => {
      let [px, py] = [x.at + sx * x.half, y.at + sy * y.half]
      for (let i = 0; i < 3; i++) {
        px = x.at + sx * width(x, py, h)
        py = y.at + sy * width(y, px, w)
      }
      return [px, py]
    }
    const end = (b: Band, along: number, side: number, vertical: boolean): Pt =>
      vertical ? [b.at + side * width(b, along, h), along] : [along, b.at + side * width(b, along, w)]
    const batch = new Batch()
    const isOver = (x: Band, y: Band) => over[p.weave](x.index, y.index)

    const draw = () => {
      for (const vertical of [true, false]) {
        const [own, other, size] = vertical ? [xs, ys, h] : [ys, xs, w]
        const colors = vertical ? down : across
        for (const b of own) {
          for (let k = 0; k <= other.length; k++) {
            const [prev, next] = [other[k - 1], other[k]]
            const cross = (o: Band, side: number, far: number): Pt =>
              vertical ? corner(b, o, side, far) : corner(o, b, far, side)
            const trim = (o: Band | undefined) => {
              if (!o || !p.edge || p.weave === 'simple') return 0
              const onTop = vertical ? isOver(b, o) : !isOver(o, b)
              return onTop ? 0 : p.edge * b.half
            }
            const a = [-1, 1].map((side) => (prev ? cross(prev, side, 1) : end(b, -2, side, vertical)))
            const z = [1, -1].map((side) => (next ? cross(next, side, -1) : end(b, size + 2, side, vertical)))
            const axis = vertical ? 1 : 0
            const [ta, tz] = [trim(prev), trim(next)]
            a.forEach((q) => (q[axis] += ta))
            z.forEach((q) => (q[axis] -= tz))
            if (z[0][axis] - a[0][axis] <= 0.2) continue
            const near = next ?? prev
            batch.add(colors[b.index][near ? near.index : 0], polyline([...a, ...z], true))
          }
        }
      }
      for (const x of xs) {
        for (const y of ys) {
          const [v, u] = [down[x.index][y.index], across[y.index][x.index]]
          const fill = isOver(x, y) ? mix(v, u, p.blend) : mix(u, v, p.blend)
          batch.add(fill, polyline([corner(x, y, -1, -1), corner(x, y, 1, -1), corner(x, y, 1, 1), corner(x, y, -1, 1)], true))
        }
      }
      batch.draw(s)
    }
    if (diagonal) s.group({ matrix: multiply(translate(W / 2, H / 2), multiply(rotate(45), translate(-w / 2, -h / 2))) }, draw)
    else draw()
    if (opens(env, p)) {
      const o = opening(env, p)
      s.rect(o.x, o.y, o.w, o.h, { fill: pal.ground })
    }
  },
  overlay(env, p) {
    if (!opens(env, p)) return
    const { s, U, pal, text, stampSize } = env
    const o = opening(env, p)
    const pad = Math.min(U * 0.05, o.w * 0.1, o.h * 0.12)
    const [w, h] = [o.w - pad * 2, o.h - pad * 2]
    if (w < 10 || h < 10) return
    const words = p.wordmark && Boolean(text.headline.trim() || text.sub.trim())
    const beside = o.w > o.h * 1.5
    const mark = stampSize ? Math.min(stampSize, h * (beside || !words ? 1 : 0.55), w * (beside && words ? 0.4 : 1)) : 0
    const gap = mark && words ? pad * 0.8 : 0
    const textW = beside ? w - mark - gap : w
    const textH = beside ? h : h - mark - gap
    const head = layoutText(words ? text.headline : '', fontOf(text), U * 0.13 * text.size, textW, textH * 0.72)
    const sub = layoutText(words ? text.sub : '', fontOf(text, true), U * 0.028 * text.size, textW, Math.max(10, textH * 0.28))
    const blockW = Math.max(head.width, sub.width)
    const blockH = head.height + sub.height
    const totalW = beside ? mark + gap + blockW : Math.max(mark, blockW)
    const left = { left: o.x + pad, center: o.x + (o.w - totalW) / 2, right: o.x + o.w - pad - totalW }[text.align]
    const cy = o.y + o.h / 2
    const top = beside ? cy - blockH / 2 : cy - (mark + gap + blockH) / 2
    if (mark) {
      const mx = beside ? left + mark / 2 : { left: left + mark / 2, center: left + totalW / 2, right: left + totalW - mark / 2 }[text.align]
      env.stamp(mx, beside ? cy : top + mark / 2, pal.ground, mark)
    }
    const tx = beside ? left + mark + gap : left
    const ty = beside ? top : top + mark + gap
    const boxW = beside ? blockW : totalW
    const chosen = pickColor(env.palette, text.inkId)
    drawText(s, head, tx, ty, boxW, text.align, chosen ?? pal.fg)
    drawText(s, sub, tx, ty + head.height, boxW, text.align, chosen ?? pal.fg, chosen ? 1 : 0.8)
  },
}
