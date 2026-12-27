import { mixHex } from '../lib/color'
import { pickColor, readableOn } from './colors'
import type { Surface } from './surface'
import { cssName } from '../state/fontStore'
import type { Align, FontId, Rect, RenderEnv, TextSettings } from './types'

export const FONTS: Record<FontId, { label: string; family: string; weight: number; tracking: number; leading: number }> = {
  serif: {
    label: 'Serif', weight: 400, tracking: -0.02, leading: 1.08,
    family: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif",
  },
  sans: {
    label: 'Sans', weight: 600, tracking: -0.025, leading: 1.08,
    family: "'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif",
  },
  mono: {
    label: 'Mono', weight: 400, tracking: -0.03, leading: 1.16,
    family: "'Cascadia Mono', Consolas, 'SF Mono', Menlo, 'DejaVu Sans Mono', monospace",
  },
}

const CUSTOM = 'custom:'
export const customFont = (family: string) => CUSTOM + family
export const isBuiltIn = (font: string): font is FontId => font in FONTS
export const familyOf = (font: string) => (font.startsWith(CUSTOM) ? font.slice(CUSTOM.length) : font)

export interface FontSpec {
  family: string
  weight: number
  italic: boolean
  tracking: number
  leading: number
}

/** The headline face, or its body-text version. */
export function fontOf(text: Pick<TextSettings, 'font' | 'weight' | 'italic'>, body = false): FontSpec {
  const base = isBuiltIn(text.font)
    ? FONTS[text.font]
    // Unknown fonts keep their own spacing, with room for tall scripts and displays.
    : { family: `'${cssName(familyOf(text.font))}', ${FONTS.sans.family}`, weight: 400, tracking: 0, leading: 1.15 }
  return body
    ? { family: base.family, weight: 400, italic: text.italic, tracking: 0, leading: 1.4 }
    : { ...base, weight: text.weight || base.weight, italic: text.italic }
}

/** Free-standing and banner subheads pair serif headlines with sans; other fonts carry through. */
export const subFontOf = (text: TextSettings) => fontOf(text.font === 'serif' ? { ...text, font: 'sans' } : text, true)

export interface TextBlock {
  lines: string[]
  size: number
  width: number
  height: number
  font: FontSpec
}

let probe: CanvasRenderingContext2D | null = null

export function measure(text: string, font: FontSpec, size: number) {
  probe ??= document.createElement('canvas').getContext('2d')!
  probe.font = `${font.italic ? 'italic ' : ''}${font.weight} ${size}px ${font.family}`
  probe.letterSpacing = `${font.tracking * size}px`
  return probe.measureText(text).width
}

function wrap(value: string, font: FontSpec, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of value.trim() ? value.trim().split('\n') : []) {
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next, font, size) > maxWidth) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    lines.push(line)
  }
  return lines
}

/** Wraps to a width, shrinking when a word or the whole block does not fit. */
export function layoutText(
  value: string, font: FontSpec, size: number, maxWidth: number, maxHeight: number,
): TextBlock {
  for (;;) {
    let lines = wrap(value, font, size, maxWidth)
    // Even out a short last line by narrowing until one more line would be needed.
    if (lines.length > 1 && lines.length < 5) {
      for (let w = maxWidth * 0.95; w > maxWidth * 0.5; w -= maxWidth * 0.05) {
        const tighter = wrap(value, font, size, w)
        if (tighter.length > lines.length || tighter.some((x) => measure(x, font, size) > maxWidth)) break
        lines = tighter
      }
    }
    let width = 0
    for (const line of lines) width = Math.max(width, measure(line, font, size))
    const height = lines.length * size * font.leading
    if ((width <= maxWidth && height <= maxHeight) || size < 9) {
      return { lines, size, width, height, font }
    }
    size *= 0.94
  }
}

export function drawText(s: Surface, block: TextBlock, x: number, y: number, w: number, align: Align, fill: string, opacity = 1) {
  const anchor = { left: x, center: x + w / 2, right: x + w }[align]
  const { family, weight, italic, tracking, leading } = block.font
  block.lines.forEach((line, i) => {
    s.text(line, anchor, y + block.size * (leading / 2 + 0.33) + i * block.size * leading, {
      family, size: block.size, weight, italic, tracking, align, fill, opacity,
    })
  })
}

type TextEnv = Pick<RenderEnv, 'W' | 'H' | 'U' | 'text' | 'stampSize' | 'pal' | 'palette'>

/** Colours of the box and the words on it. `fill` and `solid` are what Auto means for the style. */
function look({ text, pal, palette }: TextEnv, fullBleed: boolean, fill: string, solid = 1) {
  const box = pickColor(palette, text.boxId) ?? fill
  const opacity = text.boxOpacity < 0 ? solid : text.boxOpacity
  // What shows through: the palette where the engine covers the page, otherwise the ground.
  const average = fullBleed ? pal.colors.reduce((a, c, i) => mixHex(a, c, 1 / (i + 1))) : pal.ground
  const behind = mixHex(average, box, opacity)
  const chosen = pickColor(palette, text.inkId)
  return {
    box, opacity, behind, ink: chosen ?? readableOn(behind, pal.dark, pal.light),
    /** Subheads are softened, unless their colour was chosen. */
    soft: (amount: number) => (chosen ? 1 : amount),
  }
}

/** Shrinks what `make` lays out until it fits the height. No limit when `room` is 0. */
function fitHeight<T extends { height: number }>(room: number, make: (k: number) => T): T {
  let made = make(1)
  for (let k = 0.94; room > 0 && made.height > room && k > 0.15; k *= 0.94) made = make(k)
  return made
}

/** A size set by hand, in page units, and the padding it leaves room for. */
const fixedSide = (share: number, page: number, pad: number) => {
  const size = Math.max(0, share) * page
  return { size, pad: size ? Math.min(pad, size * 0.12) : pad }
}

interface PlacedText {
  rect: Rect
  /** Banners only: fixed to an edge, so the engine gets the rest of the page. */
  docked?: boolean
  draw(env: RenderEnv): void
}

/** Top left corner of a block: an anchor, plus the nudge, kept on the page. */
export function placeBlock(
  { W, H, U, text }: Pick<RenderEnv, 'W' | 'H' | 'U' | 'text'>, w: number, h: number, margin = U * 0.08,
): [number, number] {
  const edge = U * 0.025
  const keep = (v: number, size: number, page: number) => Math.min(Math.max(v, Math.min(edge, (page - size) / 2)), Math.max(page - size - edge, (page - size) / 2))
  const x = { left: margin, center: (W - w) / 2, right: W - margin - w }[text.across]
  const y = { top: margin, middle: (H - h) / 2, bottom: H - margin - h }[text.position]
  return [keep(x + text.x * W, w, W), keep(y + text.y * H, h, H)]
}

const hasWords = (text: TextSettings) => Boolean(text.headline.trim() || text.sub.trim())

function freeText(env: TextEnv, fullBleed: boolean): PlacedText | null {
  const { W, H, U, text, pal } = env
  if (!hasWords(text)) return null
  const margin = U * 0.08
  const boxed = text.style === 'panel'
  const { box, opacity, ink, soft } = look(env, fullBleed && boxed, pal.ground)
  const across = fixedSide(boxed ? text.boxW : 0, W, boxed ? U * 0.035 : 0)
  const down = fixedSide(boxed ? text.boxH : 0, H, boxed ? U * 0.035 : 0)
  const maxW = across.size ? across.size - across.pad * 2 : Math.min(W - margin * 2, U * 1.1 * text.width)
  const words = fitHeight(down.size && down.size - down.pad * 2, (k) => {
    const head = layoutText(text.headline, fontOf(text), U * 0.095 * text.size * k, maxW, H * 0.4)
    const sub = layoutText(text.sub, subFontOf(text), U * 0.03 * text.size * k, across.size ? maxW : Math.min(maxW, U * 0.72), H * 0.2)
    const gap = head.lines.length && sub.lines.length ? U * 0.025 * k : 0
    return { head, sub, gap, height: head.height + gap + sub.height }
  })
  const { head, sub, gap } = words
  const inner = across.size ? maxW : Math.max(head.width, sub.width)
  const w = inner + across.pad * 2
  const h = Math.max(down.size, words.height + down.pad * 2)
  const [left, top] = placeBlock(env, w, h, margin - across.pad)
  const [x, y] = [left + across.pad, top + (h - words.height) / 2]
  return {
    rect: { x: left, y: top, w, h },
    draw({ s }) {
      if (boxed) s.rect(left, top, w, h, { fill: box, opacity }, text.corner * U)
      drawText(s, head, x, y, inner, text.align, ink)
      drawText(s, sub, x, y + head.height + gap, inner, text.align, ink, soft(0.8))
    },
  }
}

/** A solid or frosted card stacking stamp, headline, optional rules and subheadline. */
function cardText(env: TextEnv, fullBleed: boolean): PlacedText | null {
  const { W, H, U, text, pal } = env
  if (!hasWords(text) && !env.stampSize) return null
  const glass = text.style === 'glass'
  const across = fixedSide(text.boxW, W, U * 0.055)
  const down = fixedSide(text.boxH, H, U * 0.055)
  const pad = across.pad
  const widest = across.size || Math.min(W - U * 0.05, Math.min(W * 0.76, U * 0.8) * text.width)
  // Over a bare ground, frost needs to be whiter to carry words.
  const { box, opacity, behind, ink, soft } = look(
    env, fullBleed, glass ? '#ffffff' : pal.ground === pal.light ? pal.dark : pal.light, glass ? (fullBleed ? 0.24 : 0.6) : 1)

  type Part = { h: number; draw: (s: Surface, x: number, y: number, inner: number, env: RenderEnv) => void }
  const stack = fitHeight(down.size && down.size - down.pad * 2, (k) => {
    const stamp = Math.min(env.stampSize * k, widest - pad * 2)
    const head = layoutText(text.headline, fontOf(text), U * 0.07 * text.size * k, widest - pad * 2, H * 0.35)
    const sub = layoutText(text.sub, fontOf(text, true), U * 0.032 * text.size * k, widest - pad * 2, H * 0.25)
    const parts: Part[] = []
    const rule: Part = {
      h: U * 0.075 * k,
      draw(s, x, y, inner) {
        const rw = Math.min(inner, U * 0.075)
        s.rect({ left: x, center: x + (inner - rw) / 2, right: x + inner - rw }[text.align], y + U * 0.0375 * k - 1.5, rw, 3, { fill: ink })
      },
    }
    if (stamp) {
      parts.push({
        h: stamp,
        draw: (_, x, y, inner, e) =>
          e.stamp({ left: x + stamp / 2, center: x + inner / 2, right: x + inner - stamp / 2 }[text.align], y + stamp / 2, behind, stamp),
      })
    }
    if (head.lines.length) parts.push({ h: head.height, draw: (s, x, y, inner) => drawText(s, head, x, y, inner, text.align, ink) })
    if (text.rule) parts.push(rule)
    if (sub.lines.length) parts.push({ h: sub.height, draw: (s, x, y, inner) => drawText(s, sub, x, y, inner, text.align, ink, soft(0.85)) })
    if (text.rule && sub.lines.length) parts.push(rule)
    const gap = U * (text.rule ? 0.04 : 0.018) * k
    return { parts, gap, width: Math.max(head.width, sub.width, stamp), height: parts.reduce((sum, p) => sum + p.h, 0) + gap * (parts.length - 1) }
  })
  // Off centre, the card hugs its words, or it would hardly have room to move.
  const inner = across.size || text.across === 'center' ? widest - pad * 2 : Math.max(stack.width, U * 0.12)
  const w = inner + pad * 2
  const h = Math.max(down.size, stack.height + down.pad * 2)
  const [x, y] = placeBlock(env, w, h)
  return {
    rect: { x, y, w, h },
    draw(e) {
      if (glass) e.s.glass(x, y, w, h, text.corner * U, U * 0.03, opacity, box)
      else e.s.rect(x, y, w, h, { fill: box, opacity }, text.corner * U)
      let cursor = y + (h - stack.height) / 2
      for (const part of stack.parts) {
        part.draw(e.s, x + pad, cursor, inner, e)
        cursor += part.h + stack.gap
      }
    },
  }
}

/** Text placed over the engine, measured before the engine draws. */
export function placeText(env: TextEnv, fullBleed: boolean): PlacedText | null {
  const { style } = env.text
  if (style === 'free' || style === 'panel') return freeText(env, fullBleed)
  return style === 'card' || style === 'glass' ? cardText(env, fullBleed) : null
}

/** A strip across the page. Solid, full width and at the top or bottom edge, it leaves the engine the rest of the page. */
export function placeBanner(env: TextEnv, fullBleed: boolean): PlacedText {
  const { W, H, U, text, pal } = env
  const { box, opacity, behind, ink, soft } = look(env, fullBleed, pal.accent)
  const w = (text.boxW > 0 ? text.boxW : 1) * W
  const pad = Math.min(U * 0.06, w * 0.1)
  const down = fixedSide(text.boxH, H, pad * 0.9)
  const stamp = Math.min(env.stampSize, w * 0.3, down.size ? down.size * 0.76 : Infinity)
  const stampRoom = stamp ? stamp + pad : 0
  const inner = (w - pad * 2 - stampRoom) * (text.boxW > 0 ? 1 : Math.min(1, text.width))
  const words = fitHeight(down.size && down.size - down.pad * 2, (k) => {
    const head = layoutText(text.headline, fontOf(text), U * 0.07 * text.size * k, inner, H * 0.35)
    const sub = layoutText(text.sub, subFontOf(text), U * 0.028 * text.size * k, inner, H * 0.12)
    const gap = sub.lines.length && head.lines.length ? U * 0.018 * k : 0
    return { head, sub, gap, height: head.height + gap + sub.height }
  })
  const { head, sub, gap } = words
  const h = down.size ? Math.max(down.size, words.height + down.pad * 2) : Math.max(H * 0.14, words.height + pad * 1.8, stampRoom + pad * 0.6)
  const rest = { top: 0, middle: (H - h) / 2, bottom: H - h }[text.position]
  const y = Math.min(H - h, Math.max(0, rest + text.y * H))
  const docked = !text.float && text.position !== 'middle' && text.y === 0 && w >= W && opacity >= 1 && h <= H * 0.8
  // The strip moves as far as it can, then the words move within it.
  const home = { left: 0, center: (W - w) / 2, right: W - w }[text.across]
  const left = Math.min(W - w, Math.max(0, home + text.x * W))
  const nudge = home + text.x * W - left
  const block = Math.max(head.width, sub.width)
  // The stamp takes the far side from the words.
  const stampLeft = text.across === 'right'
  const [lo, hi] = [left + pad + (stampLeft ? stampRoom : 0), left + w - pad - (stampLeft ? 0 : stampRoom) - block]
  const x = Math.min(hi, Math.max(lo, { left: lo, center: (lo + hi) / 2, right: hi }[text.across] + nudge))
  return {
    rect: { x: left, y, w, h }, docked,
    draw(e) {
      e.s.rect(left, y, w, h, { fill: box, opacity })
      const top = y + (h - words.height) / 2
      drawText(e.s, head, x, top, block, text.align, ink)
      drawText(e.s, sub, x, top + head.height + gap, block, text.align, ink, soft(0.85))
      if (stamp) e.stamp(stampLeft ? left + pad + stamp / 2 : left + w - pad - stamp / 2, y + h / 2, behind, stamp)
    },
  }
}
