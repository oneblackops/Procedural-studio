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

/** Wraps to a width, shrinking when a word or the whole block does not fit. */
export function layoutText(
  value: string, font: FontSpec, size: number, maxWidth: number, maxHeight: number,
): TextBlock {
  for (;;) {
    const lines: string[] = []
    let width = 0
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

/** Headline and subheadline standing directly on the artwork. */
export function layoutFreeText(env: Pick<RenderEnv, 'W' | 'H' | 'U' | 'text'>) {
  const { W, H, U, text } = env
  if (!text.show || !(text.headline.trim() || text.sub.trim())) return null
  const margin = U * 0.08
  const maxW = Math.min(W - margin * 2, U * 1.1)
  const head = layoutText(text.headline, fontOf(text), U * 0.095 * text.size, maxW, H * 0.4)
  const sub = layoutText(text.sub, subFontOf(text), U * 0.03 * text.size, Math.min(maxW, U * 0.72), H * 0.2)
  const gap = head.lines.length && sub.lines.length ? U * 0.025 : 0
  const w = Math.max(head.width, sub.width)
  const h = head.height + gap + sub.height
  const x = { left: margin, center: (W - w) / 2, right: W - margin - w }[text.align]
  const y = { top: margin, middle: (H - h) / 2, bottom: H - margin - h }[text.position]
  return { head, sub, gap, rect: { x, y, w, h } }
}

export function drawFreeText(env: RenderEnv, fill: string, panel: string | null) {
  const layout = layoutFreeText(env)
  if (!layout) return
  const { head, sub, gap, rect } = layout
  if (panel) {
    const pad = env.U * 0.035
    env.s.rect(rect.x - pad, rect.y - pad, rect.w + pad * 2, rect.h + pad * 2, { fill: panel })
  }
  drawText(env.s, head, rect.x, rect.y, rect.w, env.text.align, fill)
  drawText(env.s, sub, rect.x, rect.y + head.height + gap, rect.w, env.text.align, fill, 0.8)
}

/** A card stacking stamp, headline, optional rules and subheadline. */
export function drawCard(env: RenderEnv, options: { radius: number; fill: string; divider?: boolean; tall?: boolean }): Rect | null {
  const { s, W, H, U, text, stampSize } = env
  if (!text.show) return null
  const w = Math.min(W * 0.76, U * 0.8)
  const pad = U * 0.055
  const inner = w - pad * 2
  const head = layoutText(text.headline, fontOf(text), U * 0.07 * text.size, inner, H * 0.35)
  const sub = layoutText(text.sub, fontOf(text, true), U * 0.032 * text.size, inner, H * 0.25)
  const rule = options.divider ? U * 0.075 : 0
  const parts: { h: number; draw: (y: number) => void }[] = []
  const ink = readableOn(options.fill, env.pal.dark, env.pal.light)
  const x = (W - w) / 2
  const drawRule = (y: number) => {
    const rw = U * 0.075
    const rx = { left: x + pad, center: (W - rw) / 2, right: x + w - pad - rw }[text.align]
    s.rect(rx, y + rule / 2 - 1.5, rw, 3, { fill: ink })
  }
  if (stampSize) {
    const cx = { left: x + pad + stampSize / 2, center: W / 2, right: x + w - pad - stampSize / 2 }[text.align]
    parts.push({ h: stampSize, draw: (y) => env.stamp(cx, y + stampSize / 2, options.fill) })
  }
  if (head.lines.length) parts.push({ h: head.height, draw: (y) => drawText(s, head, x + pad, y, inner, text.align, ink) })
  if (rule) parts.push({ h: rule, draw: drawRule })
  if (sub.lines.length) parts.push({ h: sub.height, draw: (y) => drawText(s, sub, x + pad, y, inner, text.align, ink, 0.85) })
  if (rule) parts.push({ h: rule, draw: drawRule })
  if (!parts.length) return null
  const gap = U * (options.tall ? 0.04 : 0.018)
  const h = parts.reduce((sum, p) => sum + p.h, 0) + gap * (parts.length - 1) + pad * 2
  const y = { top: U * 0.08, middle: (H - h) / 2, bottom: H - U * 0.08 - h }[text.position]
  s.rect(x, y, w, h, { fill: options.fill }, options.radius)
  let cursor = y + pad
  for (const part of parts) {
    part.draw(cursor)
    cursor += part.h + gap
  }
  return { x, y, w, h }
}
