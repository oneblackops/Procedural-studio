import { mixHex } from '../../lib/color'
import { createRng, hashSeed } from '../../lib/random'
import { readableOn } from '../../poster/colors'
import { drawText, fontOf, FONTS, layoutText, measure, subFontOf } from '../../poster/text'
import type { Effect, Params, Rect, RenderEnv } from '../../poster/types'

const TAG_FONT = fontOf({ font: 'mono', weight: 400, italic: false }, true)

const overlaps = (a: Rect, b: Rect, pad: number) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad

/** Poster area inside the frame, split into grid panel and banner. */
function areas(env: RenderEnv, p: Params['perspective']) {
  const { W, H, U, text } = env
  const m = p.frame * U
  const page: Rect = { x: m, y: m, w: W - m * 2, h: H - m * 2 }
  const pad = U * 0.06
  const stampRoom = env.stampSize ? env.stampSize + pad : 0
  const inner = page.w - pad * 2 - stampRoom
  const head = layoutText(text.headline, fontOf(text), U * 0.07 * text.size, inner, page.h * 0.35)
  const sub = layoutText(text.sub, subFontOf(text), U * 0.028 * text.size, inner, page.h * 0.12)
  const gap = sub.lines.length && head.lines.length ? U * 0.018 : 0
  const content = head.height + gap + sub.height
  const bannerH = text.show ? Math.max(page.h * p.banner, content + pad * 1.6, stampRoom + pad * 0.6) : 0
  return { page, pad, inner, head, sub, gap, content, bannerH, stampRoom, panel: { ...page, h: page.h - bannerH } }
}

const sparkle = (x: number, y: number, r: number) => {
  const k = r * 0.12
  return `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`
}

export const perspective: Effect<'perspective'> = {
  id: 'perspective',
  label: 'Perspective grid',
  vector: true,
  defaults: {
    vanishX: 0.8, vanishY: 0.96, depth: 12, spacing: 0.22, rays: 1, lineOpacity: 0.35,
    sparkles: 18, sparkleSize: 1, showTags: true, tagSize: 1, banner: 0.2, frame: 0,
  },
  text: {
    headline: 'Small team. Long horizon.', sub: '', tags: 'est. 2026\nv1.0\nbuild log\nopen beta',
    font: 'serif', align: 'left',
  },
  textStyle: 'banner',
  usesTags: true,
  controls: [
    { type: 'slider', key: 'vanishX', label: 'Vanishing point across', min: 0, max: 1, step: 0.01 },
    { type: 'slider', key: 'vanishY', label: 'Vanishing point down', min: 0, max: 1, step: 0.01 },
    { type: 'slider', key: 'depth', label: 'Depth lines', min: 2, max: 40 },
    { type: 'slider', key: 'spacing', label: 'Depth spacing', min: 0.05, max: 0.8, step: 0.01 },
    { type: 'slider', key: 'rays', label: 'Converging lines', min: 0, max: 12 },
    { type: 'slider', key: 'lineOpacity', label: 'Line strength', min: 0.05, max: 1, step: 0.05 },
    { type: 'slider', key: 'sparkles', label: 'Sparkles', min: 0, max: 60 },
    { type: 'slider', key: 'sparkleSize', label: 'Sparkle size', min: 0.4, max: 4, step: 0.1, when: (p) => p.sparkles > 0 },
    { type: 'toggle', key: 'showTags', label: 'Badge tags' },
    { type: 'slider', key: 'tagSize', label: 'Tag size', min: 0.6, max: 2, step: 0.05, when: (p) => p.showTags },
    { type: 'slider', key: 'banner', label: 'Banner height', min: 0.1, max: 0.5, step: 0.01 },
    { type: 'slider', key: 'frame', label: 'Outer frame', min: 0, max: 0.2, step: 0.01 },
  ],
  ground: () => 'dark',
  render(env, p) {
    const { s, W, H, U, pal } = env
    const { panel } = areas(env, p)
    if (p.frame > 0) s.rect(0, 0, W, H, { fill: pal.colors[1] ?? pal.light })
    s.rect(panel.x, panel.y, panel.w, panel.h, { fill: pal.ground })
    const { x: x0, y: y0 } = panel
    const x1 = x0 + panel.w
    const y1 = y0 + panel.h
    const vx = x0 + panel.w * p.vanishX
    const vy = y0 + panel.h * p.vanishY
    const line = { stroke: pal.fg, width: U * 0.0012, opacity: p.lineOpacity }
    // Equal steps in depth shrink on the page as 1 / distance.
    let rings = ''
    let t = 0
    for (let i = 1; i <= p.depth; i++) {
      t = 1 - 1 / (1 + i * p.spacing)
      const [a, b, c, d] = [x0 + (vx - x0) * t, y0 + (vy - y0) * t, x1 + (vx - x1) * t, y1 + (vy - y1) * t]
      rings += `M${a} ${b}H${c}V${d}H${a}Z`
    }
    s.path(rings, line)
    let rays = ''
    const n = p.rays + 1
    const ray = (x: number, y: number) => (rays += `M${x} ${y}L${x + (vx - x) * t} ${y + (vy - y) * t}`)
    for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) rays += `M${x} ${y}L${vx} ${vy}`
    for (let i = 1; i < n; i++) {
      ray(x0 + (panel.w * i) / n, y0)
      ray(x0 + (panel.w * i) / n, y1)
      ray(x0, y0 + (panel.h * i) / n)
      ray(x1, y0 + (panel.h * i) / n)
    }
    s.path(rays, line)
  },
  overlay(env, p) {
    const { s, U, pal, text, seed } = env
    const { panel, pad, page, head, sub, gap, content, bannerH, inner, stampRoom } = areas(env, p)
    const placed: Rect[] = []

    if (p.showTags) {
      const rng = createRng(hashSeed(seed, 21))
      const size = U * 0.021 * p.tagSize
      const h = size * 2.5
      for (const label of text.tags.split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 16)) {
        const w = h * 1.1 + measure(label, TAG_FONT, size) + size * 2.8
        for (let tries = 0; tries < 80; tries++) {
          const r = {
            x: panel.x + pad / 2 + rng() * Math.max(0, panel.w - w - pad),
            y: panel.y + pad / 2 + rng() * Math.max(0, panel.h - h - pad), w, h,
          }
          if (placed.some((o) => overlaps(o, r, U * 0.025))) continue
          placed.push(r)
          s.rect(r.x, r.y, w, h, { fill: mixHex(pal.ground, pal.fg, 0.07), stroke: mixHex(pal.ground, pal.fg, 0.28), width: U * 0.001 })
          const chip = pal.colors[1] ?? pal.accent
          s.rect(r.x, r.y, h * 1.1, h, { fill: chip })
          s.circle(r.x + h * 0.55, r.y + h / 2, h * 0.16, { fill: readableOn(chip, pal.dark, pal.light) })
          s.text(label, r.x + h * 1.1 + size * 1.4, r.y + h / 2 + size * 0.34, {
            family: FONTS.mono.family, size, weight: 400, fill: pal.fg, align: 'left',
          })
          break
        }
      }
    }

    const rng = createRng(hashSeed(seed, 22))
    const quiet = mixHex(pal.ground, pal.fg, 0.55)
    let left = p.sparkles
    for (let tries = 0; tries < p.sparkles * 10 && left > 0; tries++) {
      const big = rng() < 0.5
      const r = U * (big ? 0.012 : 0.0075) * p.sparkleSize
      const x = panel.x + r + rng() * (panel.w - r * 2)
      const y = panel.y + r + rng() * (panel.h - r * 2)
      const color = big ? pal.colors[Math.floor(rng() * Math.min(3, pal.colors.length))] : quiet
      const box = { x: x - r, y: y - r, w: r * 2, h: r * 2 }
      if (placed.some((o) => overlaps(o, box, U * 0.01))) continue
      placed.push(box)
      s.path(sparkle(x, y, r), { fill: color })
      left--
    }

    if (!bannerH) return
    const y = page.y + page.h - bannerH
    const ink = readableOn(pal.accent, pal.dark, pal.light)
    s.rect(page.x, y, page.w, bannerH, { fill: pal.accent })
    const top = y + (bannerH - content) / 2
    drawText(s, head, page.x + pad, top, inner, text.align, ink)
    drawText(s, sub, page.x + pad, top + head.height + gap, inner, text.align, ink, 0.85)
    if (stampRoom) env.stamp(page.x + page.w - pad - env.stampSize / 2, y + bannerH / 2, pal.accent)
  },
}
