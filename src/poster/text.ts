import { mixHex } from '../lib/color'
import { readableOn } from './colors'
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

type TextEnv = Pick<RenderEnv, 'W' | 'H' | 'U' | 'text' | 'stampSize' | 'pal'>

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

function freeText(env: TextEnv): PlacedText | null {
  const { W, H, U, text, pal } = env
  if (!hasWords(text)) return null
  const margin = U * 0.08
  const maxW = Math.min(W - margin * 2, U * 1.1 * text.width)
  const head = layoutText(text.headline, fontOf(text), U * 0.095 * text.size, maxW, H * 0.4)
  const sub = layoutText(text.sub, subFontOf(text), U * 0.03 * text.size, Math.min(maxW, U * 0.72), H * 0.2)
  const gap = head.lines.length && sub.lines.length ? U * 0.025 : 0
  const w = Math.max(head.width, sub.width)
  const h = head.height + gap + sub.height
  const pad = text.style === 'panel' ? U * 0.035 : 0
  const [left, top] = placeBlock(env, w + pad * 2, h + pad * 2, margin - pad)
  const [x, y] = [left + pad, top + pad]
  return {
    rect: { x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2 },
    draw({ s }) {
      if (pad) s.rect(x - pad, y - pad, w + pad * 2, h + pad * 2, { fill: pal.ground }, text.corner * U)
      drawText(s, head, x, y, w, text.align, pal.fg)
      drawText(s, sub, x, y + head.height + gap, w, text.align, pal.fg, 0.8)
    },
  }
}

/** A solid or frosted card stacking stamp, headline, optional rules and subheadline. */
function cardText(env: TextEnv, fullBleed: boolean): PlacedText | null {
  const { W, H, U, text, stampSize, pal } = env
  if (!hasWords(text) && !stampSize) return null
  const glass = text.style === 'glass'
  const pad = U * 0.055
  const widest = Math.min(W - U * 0.05, Math.min(W * 0.76, U * 0.8) * text.width)
  const fill = pal.ground === pal.light ? pal.dark : pal.light
  // Frost settles near the average colour behind it, lightened: the palette where the engine
  // covers the page, otherwise the ground, which needs a whiter frost to carry words.
  const tint = fullBleed ? 0.24 : 0.6
  const average = fullBleed ? pal.colors.reduce((a, c, i) => mixHex(a, c, 1 / (i + 1))) : pal.ground
  const behind = glass ? mixHex(average, '#ffffff', tint) : fill
  const ink = readableOn(behind, pal.dark, pal.light)
  const head = layoutText(text.headline, fontOf(text), U * 0.07 * text.size, widest - pad * 2, H * 0.35)
  const sub = layoutText(text.sub, fontOf(text, true), U * 0.032 * text.size, widest - pad * 2, H * 0.25)
  // Off centre, the card hugs its words, or it would hardly have room to move.
  const inner = text.across === 'center' ? widest - pad * 2 : Math.max(head.width, sub.width, stampSize, U * 0.12)
  const w = inner + pad * 2
  const parts: { h: number; draw: (s: Surface, y: number, env: RenderEnv) => void }[] = []
  const rule = {
    h: U * 0.075,
    draw(s: Surface, y: number) {
      const rw = U * 0.075
      const rx = { left: x + pad, center: x + (w - rw) / 2, right: x + w - pad - rw }[text.align]
      s.rect(rx, y + U * 0.0375 - 1.5, rw, 3, { fill: ink })
    },
  }
  if (stampSize) {
    parts.push({
      h: stampSize,
      draw: (_, y, e) =>
        e.stamp({ left: x + pad + stampSize / 2, center: x + w / 2, right: x + w - pad - stampSize / 2 }[text.align], y + stampSize / 2, behind),
    })
  }
  if (head.lines.length) parts.push({ h: head.height, draw: (s, y) => drawText(s, head, x + pad, y, inner, text.align, ink) })
  if (text.rule) parts.push(rule)
  if (sub.lines.length) parts.push({ h: sub.height, draw: (s, y) => drawText(s, sub, x + pad, y, inner, text.align, ink, 0.85) })
  if (text.rule && sub.lines.length) parts.push(rule)
  const gap = U * (text.rule ? 0.04 : 0.018)
  const h = parts.reduce((sum, p) => sum + p.h, 0) + gap * (parts.length - 1) + pad * 2
  const [x, y] = placeBlock(env, w, h)
  return {
    rect: { x, y, w, h },
    draw(e) {
      if (glass) e.s.glass(x, y, w, h, text.corner * U, U * 0.03, tint)
      else e.s.rect(x, y, w, h, { fill }, text.corner * U)
      let cursor = y + pad
      for (const part of parts) {
        part.draw(e.s, cursor, e)
        cursor += part.h + gap
      }
    },
  }
}

/** Text placed over the engine, measured before the engine draws. */
export function placeText(env: TextEnv, fullBleed: boolean): PlacedText | null {
  const { style } = env.text
  if (style === 'free' || style === 'panel') return freeText(env)
  return style === 'card' || style === 'glass' ? cardText(env, fullBleed) : null
}

/** A solid strip across the page. At the top or bottom edge, the engine gets the space that is left. */
export function placeBanner({ W, H, U, text, stampSize, pal }: TextEnv): PlacedText {
  const pad = U * 0.06
  const stampRoom = stampSize ? stampSize + pad : 0
  const inner = (W - pad * 2 - stampRoom) * Math.min(1, text.width)
  const head = layoutText(text.headline, fontOf(text), U * 0.07 * text.size, inner, H * 0.35)
  const sub = layoutText(text.sub, subFontOf(text), U * 0.028 * text.size, inner, H * 0.12)
  const gap = sub.lines.length && head.lines.length ? U * 0.018 : 0
  const content = head.height + gap + sub.height
  const h = Math.max(H * 0.14, content + pad * 1.8, stampRoom + pad * 0.6)
  const rest = { top: 0, middle: (H - h) / 2, bottom: H - h }[text.position]
  const y = Math.min(H - h, Math.max(0, rest + text.y * H))
  const docked = !text.float && text.position !== 'middle' && text.y === 0
  const block = Math.max(head.width, sub.width)
  // The stamp takes the far side from the words.
  const stampLeft = text.across === 'right'
  const [lo, hi] = [pad + (stampLeft ? stampRoom : 0), W - pad - (stampLeft ? 0 : stampRoom) - block]
  const x = Math.min(hi, Math.max(lo, { left: lo, center: (lo + hi) / 2, right: hi }[text.across] + text.x * W))
  const ink = readableOn(pal.accent, pal.dark, pal.light)
  return {
    rect: { x: 0, y, w: W, h }, docked,
    draw(env) {
      env.s.rect(0, y, W, h, { fill: pal.accent })
      const top = y + (h - content) / 2
      drawText(env.s, head, x, top, block, text.align, ink)
      drawText(env.s, sub, x, top + head.height + gap, block, text.align, ink, 0.85)
      if (stampRoom) env.stamp(stampLeft ? pad + stampSize / 2 : W - pad - stampSize / 2, y + h / 2, pal.accent)
    },
  }
}
