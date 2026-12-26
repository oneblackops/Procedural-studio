import { mixHex, multiplyHex } from '../../lib/color'
import { createRng, hashSeed, shuffled } from '../../lib/random'
import { readableOn } from '../../poster/colors'
import { drawText, fontOf, layoutText } from '../../poster/text'
import type { Effect, Params, RenderEnv } from '../../poster/types'

function layout({ W, H, U }: RenderEnv, p: Params['woven']) {
  const pitch = U / p.columns
  const cols = Math.ceil(W / pitch / 2) * 2 + 1
  const rows = Math.ceil(H / pitch / 2) * 2 + 1
  // Band centres, symmetric about the page centre.
  const xs = Array.from({ length: cols + 1 }, (_, i) => W / 2 + (i - cols / 2) * pitch)
  const ys = Array.from({ length: rows + 1 }, (_, i) => H / 2 + (i - rows / 2) * pitch)
  return { pitch, half: (pitch * p.band) / 2, xs, ys, cols, rows }
}

/** The opening spans whole cells, from the inner edge of one band to another. */
function cutoutRect(env: RenderEnv, p: Params['woven']) {
  const { pitch, half, xs, ys, cols, rows } = layout(env, p)
  const spanX = Math.min(p.cutCols, Math.floor(env.W / pitch))
  const spanY = Math.min(p.cutRows, Math.floor(env.H / pitch))
  const i = Math.floor((cols - spanX) / 2)
  const j = Math.floor((rows - spanY) / 2)
  return { x: xs[i] + half, y: ys[j] + half, w: spanX * pitch - half * 2, h: spanY * pitch - half * 2 }
}

export const woven: Effect<'woven'> = {
  id: 'woven',
  label: 'Woven plaid',
  vector: true,
  defaults: { columns: 7, band: 0.26, coloring: 'segments', crossing: 'multiply', cutout: true, cutCols: 5, cutRows: 2 },
  text: { headline: 'heddle', sub: '', font: 'sans', align: 'center', position: 'middle' },
  brand: { placement: 'stamp' },
  textStyle: 'cutout',
  controls: [
    { type: 'slider', key: 'columns', label: 'Bands', min: 2, max: 24 },
    { type: 'slider', key: 'band', label: 'Band width', min: 0.04, max: 0.95, step: 0.01 },
    { type: 'choice', key: 'coloring', label: 'Band colour', options: [{ value: 'segments', label: 'Changing' }, { value: 'bands', label: 'One per band' }] },
    { type: 'choice', key: 'crossing', label: 'Crossings', options: [{ value: 'multiply', label: 'Multiply' }, { value: 'mix', label: 'Mix' }, { value: 'weave', label: 'Over / under' }] },
    { type: 'toggle', key: 'cutout', label: 'Logo cutout' },
    { type: 'slider', key: 'cutCols', label: 'Cutout width', min: 1, max: 12, when: (p) => p.cutout },
    { type: 'slider', key: 'cutRows', label: 'Cutout height', min: 1, max: 12, when: (p) => p.cutout },
  ],
  ground: () => 'light',
  render(env, p) {
    const { s, W, H, pal, seed } = env
    s.rect(0, 0, W, H, { fill: pal.ground })
    const { xs, ys, half } = layout(env, p)
    const rng = createRng(hashSeed(seed, 61))
    // Deal colours in shuffled rounds so neighbours rarely match.
    const dealer = () => {
      let deck: string[] = []
      let last = ''
      return () => {
        if (!deck.length) deck = shuffled(pal.colors, rng)
        if (deck[0] === last && deck.length > 1) deck.push(deck.shift()!)
        return (last = deck.shift()!)
      }
    }
    const perBand = p.coloring === 'bands'
    const deal = dealer()
    const down = xs.map(() => {
      const next = dealer()
      const own = deal()
      return Array.from({ length: ys.length + 1 }, () => (perBand ? own : next()))
    })
    const across = ys.map(() => {
      const next = dealer()
      const own = deal()
      return Array.from({ length: xs.length + 1 }, () => (perBand ? own : next()))
    })
    const edges = (list: number[], end: number) => [-1, ...list, end + 1]
    const ex = edges(xs, W)
    const ey = edges(ys, H)
    xs.forEach((x, i) => {
      for (let j = 0; j <= ys.length; j++) {
        const y0 = j === 0 ? Math.min(ey[0], ys[0] - half) : ys[j - 1] + half
        const y1 = j === ys.length ? Math.max(ey[j + 1], ys[j - 1] + half) : ys[j] - half
        if (y1 > y0) s.rect(x - half, y0, half * 2, y1 - y0, { fill: down[i][j] })
      }
    })
    ys.forEach((y, j) => {
      for (let i = 0; i <= xs.length; i++) {
        const x0 = i === 0 ? Math.min(ex[0], xs[0] - half) : xs[i - 1] + half
        const x1 = i === xs.length ? Math.max(ex[i + 1], xs[i - 1] + half) : xs[i] - half
        if (x1 > x0) s.rect(x0, y - half, x1 - x0, half * 2, { fill: across[j][i] })
      }
    })
    xs.forEach((x, i) =>
      ys.forEach((y, j) => {
        const v = down[i][j]
        const h = across[j][i]
        const fill = p.crossing === 'multiply' ? multiplyHex(v, h) : p.crossing === 'mix' ? mixHex(v, h, 0.5) : (i + j) % 2 ? v : h
        s.rect(x - half, y - half, half * 2, half * 2, { fill })
      }),
    )
    if (p.cutout) {
      const c = cutoutRect(env, p)
      s.rect(c.x, c.y, c.w, c.h, { fill: pal.ground })
    }
  },
  overlay(env, p) {
    if (!p.cutout) return
    const { s, U, pal, text, stampSize } = env
    const c = cutoutRect(env, p)
    const ink = readableOn(pal.ground, pal.dark, pal.light)
    const pad = Math.min(U * 0.05, c.w * 0.1, c.h * 0.12)
    const w = c.w - pad * 2
    const h = c.h - pad * 2
    const hasText = text.show && Boolean(text.headline.trim() || text.sub.trim())
    const beside = c.w > c.h * 1.5
    const mark = stampSize ? Math.min(stampSize, h * (beside || !hasText ? 1 : 0.55), w * (beside && hasText ? 0.4 : 1)) : 0
    const gap = mark && hasText ? pad * 0.8 : 0
    const textW = beside ? w - mark - gap : w
    const textH = beside ? h : h - mark - gap
    const head = layoutText(hasText ? text.headline : '', fontOf(text), U * 0.13 * text.size, textW, textH * 0.75)
    const sub = layoutText(hasText ? text.sub : '', fontOf(text, true), U * 0.028 * text.size, textW, Math.max(10, textH * 0.25))
    const blockW = Math.max(head.width, sub.width)
    const blockH = head.height + sub.height
    const totalW = beside ? mark + gap + blockW : Math.max(mark, blockW)
    const left = { left: c.x + pad, center: c.x + (c.w - totalW) / 2, right: c.x + c.w - pad - totalW }[text.align]
    const cy = c.y + c.h / 2
    let tx = left
    let ty = cy - blockH / 2
    if (beside) {
      if (mark) env.stamp(left + mark / 2, cy, pal.ground, mark)
      tx = left + mark + gap
    } else {
      const top = cy - (mark + gap + blockH) / 2
      if (mark) env.stamp({ left: left + mark / 2, center: left + totalW / 2, right: left + totalW - mark / 2 }[text.align], top + mark / 2, pal.ground, mark)
      ty = top + mark + gap
    }
    const boxW = beside ? blockW : totalW
    drawText(s, head, tx, ty, boxW, text.align, ink)
    drawText(s, sub, tx, ty + head.height, boxW, text.align, ink, 0.8)
  },
}
