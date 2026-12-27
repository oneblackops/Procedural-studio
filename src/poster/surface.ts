import { createRng, hashSeed } from '../lib/random'
import type { Matrix } from '../lib/types'

export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light' | 'difference'

export interface Gradient {
  kind: 'linear' | 'radial'
  /** Start and end of a linear blend, or the centre and any point on the rim of a radial one. */
  from: [number, number]
  to: [number, number]
  /** Offset 0 to 1, colour, opacity. */
  stops: [number, string, number][]
}

export interface Paint {
  fill?: string
  /** Replaces the fill colour. Coordinates are those of the path. */
  gradient?: Gradient
  stroke?: string
  width?: number
  opacity?: number
  cap?: 'butt' | 'round' | 'square'
  join?: 'miter' | 'round' | 'bevel'
  evenodd?: boolean
  dash?: number[]
  dashOffset?: number
}

export interface TextPaint {
  family: string
  size: number
  weight: number
  italic?: boolean
  fill: string
  /** Outlined letters: set fill to 'none'. */
  stroke?: string
  strokeWidth?: number
  align: 'left' | 'center' | 'right'
  /** Letter spacing in em. */
  tracking?: number
  opacity?: number
}

export interface GroupOptions {
  matrix?: Matrix
  opacity?: number
  blend?: Blend
  /** Path data that clips the group's content. */
  clip?: string
}

/**
 * Everything a poster is drawn with. Effects only ever talk to this, so the
 * canvas preview, PNG, JPEG and SVG all come from the same drawing code.
 */
export interface Surface {
  path(d: string, paint: Paint): void
  rect(x: number, y: number, w: number, h: number, paint: Paint, radius?: number): void
  circle(x: number, y: number, r: number, paint: Paint): void
  text(value: string, x: number, y: number, paint: TextPaint): void
  group(options: GroupOptions, draw: () => void): void
  /** Single characters at exact positions; each row shares one y. */
  glyphs(rows: GlyphRow[], paint: TextPaint): void
  /** Registers reusable artwork; `use` stamps it. `reach` is how far the drawing extends from 0,0. Give it for marks stamped in their thousands. */
  define(id: string, draw: () => void, reach?: number): void
  use(id: string, matrix: Matrix): void
  grain(w: number, h: number, amount: number, seed: number): void
  vignette(w: number, h: number, amount: number): void
  /** Frosted panel that blurs what is behind it. Vector formats get a translucent panel. */
  glass(x: number, y: number, w: number, h: number, radius: number, blur: number, tint: number, color: string): void
  /** Device pixels, for engines computed per pixel. `maxScale` caps the work for soft images. Canvas only. */
  pixels?(w: number, h: number, fill: PixelFill, maxScale?: number): void
  /** A picture made at the size it will be shown, such as a 3D view. Canvas only. */
  picture?(x: number, y: number, w: number, h: number, make: (pw: number, ph: number, scale: number) => CanvasImageSource): void
}

export type PixelFill = (data: Uint8ClampedArray, pw: number, ph: number, scale: number) => void

export interface GlyphRow {
  chars: string
  xs: number[]
  y: number
}

const GRAIN_TILE = 512
let grainTile: HTMLCanvasElement | null = null

function getGrainTile(): HTMLCanvasElement {
  if (grainTile) return grainTile
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = GRAIN_TILE
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(GRAIN_TILE, GRAIN_TILE)
  const rng = createRng(90210)
  for (let i = 0; i < image.data.length; i += 4) {
    // Black and white specks with varying alpha show up on any colour.
    const v = rng() + rng() - 1
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v > 0 ? 255 : 0
    image.data[i + 3] = Math.abs(v) * 190
  }
  ctx.putImageData(image, 0, 0)
  return (grainTile = canvas)
}

export class CanvasSurface implements Surface {
  private defs = new Map<string, () => void>()
  private paths = new Map<string, Path2D>()
  private stamps = new Map<string, { reach: number; used: number; sprites: Map<number, HTMLCanvasElement> }>()
  private ctx: CanvasRenderingContext2D
  private scale: number

  constructor(ctx: CanvasRenderingContext2D, scale: number) {
    this.ctx = ctx
    this.scale = scale
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
  }

  private paint(path: Path2D, p: Paint) {
    const { ctx } = this
    ctx.globalAlpha = p.opacity ?? 1
    if (p.gradient || (p.fill && p.fill !== 'none')) {
      ctx.fillStyle = p.gradient ? this.blend(p.gradient) : p.fill!
      ctx.fill(path, p.evenodd ? 'evenodd' : 'nonzero')
    }
    if (p.stroke && p.stroke !== 'none') {
      ctx.strokeStyle = p.stroke
      ctx.lineWidth = p.width ?? 1
      ctx.lineCap = p.cap ?? 'butt'
      ctx.lineJoin = p.join ?? 'miter'
      ctx.setLineDash(p.dash ?? [])
      ctx.lineDashOffset = p.dashOffset ?? 0
      ctx.stroke(path)
    }
    ctx.globalAlpha = 1
  }

  private blend({ kind, from, to, stops }: Gradient) {
    const g = kind === 'linear'
      ? this.ctx.createLinearGradient(...from, ...to)
      : this.ctx.createRadialGradient(...from, 0, ...from, Math.hypot(to[0] - from[0], to[1] - from[1]))
    for (const [offset, color, alpha] of stops) g.addColorStop(offset, `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`)
    return g
  }

  private parse(d: string) {
    let path = this.paths.get(d)
    if (!path) this.paths.set(d, (path = new Path2D(d)))
    return path
  }

  path(d: string, paint: Paint) {
    this.paint(this.parse(d), paint)
  }

  rect(x: number, y: number, w: number, h: number, paint: Paint, radius = 0) {
    const path = new Path2D()
    if (radius > 0) path.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2))
    else path.rect(x, y, w, h)
    this.paint(path, paint)
  }

  circle(x: number, y: number, r: number, paint: Paint) {
    const path = new Path2D()
    path.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
    this.paint(path, paint)
  }

  private setText(p: TextPaint) {
    const { ctx } = this
    ctx.font = `${p.italic ? 'italic ' : ''}${p.weight} ${p.size}px ${p.family}`
    ctx.letterSpacing = `${(p.tracking ?? 0) * p.size}px`
    ctx.textAlign = p.align
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = p.fill
    ctx.globalAlpha = p.opacity ?? 1
  }

  text(value: string, x: number, y: number, p: TextPaint) {
    const { ctx } = this
    this.setText(p)
    if (p.fill !== 'none') ctx.fillText(value, x, y)
    if (p.stroke) {
      ctx.strokeStyle = p.stroke
      ctx.lineWidth = p.strokeWidth ?? 1
      ctx.lineJoin = 'round'
      ctx.setLineDash([])
      ctx.strokeText(value, x, y)
    }
    ctx.globalAlpha = 1
  }

  glyphs(rows: GlyphRow[], p: TextPaint) {
    this.setText(p)
    for (const { chars, xs, y } of rows) for (let i = 0; i < xs.length; i++) this.ctx.fillText(chars[i], xs[i], y)
    this.ctx.globalAlpha = 1
  }

  group({ matrix, opacity = 1, blend = 'normal', clip }: GroupOptions, draw: () => void) {
    const base = this.ctx
    base.save()
    if (matrix) base.transform(...matrix)
    if (clip) base.clip(this.parse(clip))
    if (opacity >= 1 && blend === 'normal') {
      draw()
    } else {
      // Composite as one layer, or overlapping shapes would show through each other.
      const layer = document.createElement('canvas')
      layer.width = base.canvas.width
      layer.height = base.canvas.height
      this.ctx = layer.getContext('2d')!
      this.ctx.setTransform(base.getTransform())
      draw()
      this.ctx = base
      base.setTransform(1, 0, 0, 1, 0, 0)
      base.globalAlpha = opacity
      base.globalCompositeOperation = blend === 'normal' ? 'source-over' : blend
      base.drawImage(layer, 0, 0)
    }
    base.restore()
  }

  define(id: string, draw: () => void, reach?: number) {
    this.defs.set(id, draw)
    if (reach) this.stamps.set(id, { reach: reach * 1.05, used: 0, sprites: new Map() })
  }

  use(id: string, matrix: Matrix) {
    const stamp = this.stamps.get(id)
    if (stamp && ++stamp.used > 60) {
      const { ctx } = this
      const m = ctx.getTransform()
      const px = stamp.reach * Math.hypot(matrix[0], matrix[1]) * Math.hypot(m.a, m.b)
      if (px <= 128) {
        // Thousands of small outlines can make the browser drop the canvas; copies of a picture cannot.
        const half = 2 ** Math.max(2, Math.ceil(Math.log2(px)))
        let sprite = stamp.sprites.get(half)
        if (!sprite) stamp.sprites.set(half, (sprite = this.sprite(id, stamp.reach, half)))
        ctx.save()
        ctx.transform(...matrix)
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(sprite, -stamp.reach, -stamp.reach, stamp.reach * 2, stamp.reach * 2)
        ctx.restore()
        return
      }
    }
    this.group({ matrix }, this.defs.get(id)!)
  }

  private sprite(id: string, reach: number, half: number) {
    const base = this.ctx
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = half * 2
    this.ctx = canvas.getContext('2d')!
    this.ctx.setTransform(half / reach, 0, 0, half / reach, half, half)
    this.defs.get(id)!()
    this.ctx = base
    return canvas
  }

  grain(w: number, h: number, amount: number, seed: number) {
    const { ctx } = this
    const offset = hashSeed(seed) % GRAIN_TILE
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    // Speck size follows the poster, so a 3x export looks like the preview.
    ctx.scale(1.3, 1.3)
    ctx.translate(-offset, -offset)
    ctx.globalAlpha = amount
    ctx.fillStyle = ctx.createPattern(getGrainTile(), 'repeat')!
    ctx.fillRect(0, 0, w + offset, h + offset)
    ctx.restore()
  }

  vignette(w: number, h: number, amount: number) {
    const { ctx } = this
    const gradient = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2)
    gradient.addColorStop(0, 'rgba(0,0,0,0)')
    gradient.addColorStop(1, `rgba(0,0,0,${amount})`)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  }

  glass(x: number, y: number, w: number, h: number, radius: number, blur: number, tint: number, color: string) {
    const { ctx } = this
    const m = ctx.getTransform()
    const [px, py, pw, ph] = [m.a * x + m.e, m.d * y + m.f, w * m.a, h * m.d]
    // Copy with a margin, so the blur has real pixels to pull in at the edges.
    const edge = blur * m.a * 2
    const copy = document.createElement('canvas')
    copy.width = Math.max(1, Math.ceil(pw + edge * 2))
    copy.height = Math.max(1, Math.ceil(ph + edge * 2))
    copy.getContext('2d')!.drawImage(ctx.canvas, edge - px, edge - py)
    const shape = new Path2D()
    shape.roundRect(x, y, w, h, radius)
    ctx.save()
    ctx.clip(shape)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.filter = `blur(${blur * m.a}px) saturate(1.25)`
    ctx.drawImage(copy, px - edge, py - edge)
    ctx.restore()
    this.paint(shape, { fill: color, opacity: tint })
    this.paint(shape, { stroke: '#ffffff', width: 1.5, opacity: 0.55 })
  }

  picture(x: number, y: number, w: number, h: number, make: (pw: number, ph: number, scale: number) => CanvasImageSource) {
    const size = (n: number) => Math.max(1, Math.round(n * this.scale))
    this.ctx.imageSmoothingQuality = 'high'
    this.ctx.drawImage(make(size(w), size(h), this.scale), x, y, w, h)
  }

  pixels(w: number, h: number, fill: PixelFill, maxScale = Infinity) {
    const layer = document.createElement('canvas')
    const scale = Math.min(this.scale, maxScale)
    layer.width = Math.max(1, Math.round(w * scale))
    layer.height = Math.max(1, Math.round(h * scale))
    const ctx = layer.getContext('2d')!
    const image = ctx.createImageData(layer.width, layer.height)
    fill(image.data, layer.width, layer.height, scale)
    ctx.putImageData(image, 0, 0)
    this.ctx.imageSmoothingQuality = 'high'
    this.ctx.drawImage(layer, 0, 0, w, h)
  }
}

const num = (n: number) => String(Math.round(n * 1000) / 1000)
const escapeXml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export class SvgSurface implements Surface {
  private body: string[] = []
  private defs: string[] = []
  private nextId = 0
  /** Identical definitions share one id, which keeps animated files small. */
  private known = new Map<string, string>()
  private alias = new Map<string, string>()

  private defOnce(markup: string, wrap: (id: string) => string): string {
    let id = this.known.get(markup)
    if (!id) {
      id = `d${this.nextId++}`
      this.known.set(markup, id)
      this.defs.push(wrap(id))
    }
    return id
  }

  raw(markup: string) {
    this.body.push(markup)
  }

  private blend({ kind, from, to, stops }: Gradient) {
    const inner = stops.map(([o, color, alpha]) => `<stop offset="${num(o)}" stop-color="${color}"${alpha < 1 ? ` stop-opacity="${num(alpha)}"` : ''}/>`).join('')
    const [tag, at] = kind === 'linear'
      ? ['linearGradient', `x1="${num(from[0])}" y1="${num(from[1])}" x2="${num(to[0])}" y2="${num(to[1])}"`]
      : ['radialGradient', `cx="${num(from[0])}" cy="${num(from[1])}" r="${num(Math.hypot(to[0] - from[0], to[1] - from[1]))}"`]
    const body = `gradientUnits="userSpaceOnUse" ${at}>${inner}</${tag}>`
    return `url(#${this.defOnce(tag + body, (id) => `<${tag} id="${id}" ${body}`)})`
  }

  private paint(p: Paint) {
    const stroked = p.stroke && p.stroke !== 'none'
    return (
      ` fill="${p.gradient ? this.blend(p.gradient) : (p.fill ?? 'none')}"` +
      (p.evenodd ? ' fill-rule="evenodd"' : '') +
      (stroked ? ` stroke="${p.stroke}" stroke-width="${num(p.width ?? 1)}"` : '') +
      (stroked && p.cap ? ` stroke-linecap="${p.cap}"` : '') +
      (stroked && p.join ? ` stroke-linejoin="${p.join}"` : '') +
      (stroked && p.dash?.length ? ` stroke-dasharray="${p.dash.map(num).join(' ')}" stroke-dashoffset="${num(p.dashOffset ?? 0)}"` : '') +
      (p.opacity !== undefined && p.opacity < 1 ? ` opacity="${num(p.opacity)}"` : '')
    )
  }

  path(d: string, paint: Paint) {
    this.body.push(`<path d="${d}"${this.paint(paint)}/>`)
  }

  rect(x: number, y: number, w: number, h: number, paint: Paint, radius = 0) {
    this.body.push(
      `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"${radius ? ` rx="${num(radius)}"` : ''}${this.paint(paint)}/>`,
    )
  }

  circle(x: number, y: number, r: number, paint: Paint) {
    this.body.push(`<circle cx="${num(x)}" cy="${num(y)}" r="${num(Math.max(0, r))}"${this.paint(paint)}/>`)
  }

  glyphs(rows: GlyphRow[], p: TextPaint) {
    for (const row of rows) this.write(row.chars, row.xs.map(num).join(' '), row.y, p)
  }

  text(value: string, x: number, y: number, p: TextPaint) {
    this.write(value, num(x), y, p)
  }

  private write(value: string, x: string, y: number, p: TextPaint) {
    const anchor = { left: 'start', center: 'middle', right: 'end' }[p.align]
    this.body.push(
      `<text xml:space="preserve" x="${x}" y="${num(y)}" font-family="${escapeXml(p.family)}" font-size="${num(p.size)}" font-weight="${p.weight}"${p.italic ? ' font-style="italic"' : ''} text-anchor="${anchor}" fill="${p.fill}"` +
        (p.stroke ? ` stroke="${p.stroke}" stroke-width="${num(p.strokeWidth ?? 1)}" stroke-linejoin="round"` : '') +
        (p.tracking ? ` letter-spacing="${num(p.tracking * p.size)}"` : '') +
        (p.opacity !== undefined && p.opacity < 1 ? ` opacity="${num(p.opacity)}"` : '') +
        `>${escapeXml(value)}</text>`,
    )
  }

  capture(draw: () => void): string {
    const outer = this.body
    this.body = []
    draw()
    const inner = this.body.join('')
    this.body = outer
    return inner
  }

  group({ matrix, opacity = 1, blend = 'normal', clip }: GroupOptions, draw: () => void) {
    let inner = this.capture(draw)
    if (clip) {
      const path = `<path d="${clip}"/>`
      const id = this.defOnce(`clip${path}`, (name) => `<clipPath id="${name}">${path}</clipPath>`)
      inner = `<g clip-path="url(#${id})">${inner}</g>`
    }
    this.body.push(
      '<g' +
        (matrix ? ` transform="matrix(${matrix.map(num).join(' ')})"` : '') +
        (opacity < 1 ? ` opacity="${num(opacity)}"` : '') +
        (blend === 'normal' ? '' : ` style="mix-blend-mode:${blend}"`) +
        `>${inner}</g>`,
    )
  }

  define(id: string, draw: () => void) {
    const inner = this.capture(draw)
    this.alias.set(id, this.defOnce(inner, (name) => `<g id="${name}">${inner}</g>`))
  }

  use(id: string, matrix: Matrix) {
    this.body.push(`<use href="#${this.alias.get(id)}" transform="matrix(${matrix.map(num).join(' ')})"/>`)
  }

  grain(w: number, h: number, amount: number, seed: number) {
    const noise =
        `<feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${seed % 1000}"/>` +
        `<feColorMatrix values="9 0 0 0 -4.5 9 0 0 0 -4.5 9 0 0 0 -4.5 0 ${num(amount * 0.5)} 0 0 ${num(-amount * 0.075)}"/>`
    const id = this.defOnce(noise, (name) => `<filter id="${name}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${noise}</filter>`)
    this.body.push(`<rect width="${w}" height="${h}" filter="url(#${id})"/>`)
  }

  vignette(w: number, h: number, amount: number) {
    const r = Math.hypot(w, h) / 2
    this.defs.push(
      `<radialGradient id="vignette" gradientUnits="userSpaceOnUse" cx="${w / 2}" cy="${h / 2}" r="${num(r)}">` +
        `<stop offset="${num((Math.min(w, h) * 0.3) / r)}" stop-opacity="0"/><stop offset="1" stop-opacity="${num(amount)}"/></radialGradient>`,
    )
    this.body.push(`<rect width="${w}" height="${h}" fill="url(#vignette)"/>`)
  }

  glass(x: number, y: number, w: number, h: number, radius: number, _blur: number, tint: number, color: string) {
    this.rect(x, y, w, h, { fill: color, opacity: tint }, radius)
    this.rect(x, y, w, h, { stroke: '#ffffff', width: 1.5, opacity: 0.55 }, radius)
  }

  /** `fontCss` receives the markup and returns any @font-face rules it needs. */
  toString(w: number, h: number, fontCss: (markup: string) => string, extraCss = '') {
    const css = fontCss(this.defs.join('') + this.body.join('')) + extraCss
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
      (css ? `<style>${css}</style>` : '') +
      `<defs><clipPath id="page"><rect width="${w}" height="${h}"/></clipPath>${this.defs.join('')}</defs>` +
      `<g clip-path="url(#page)" stroke-miterlimit="10">${this.body.join('')}</g></svg>`
    )
  }
}

export type SceneNode =
  | { k: 'path'; d: string; paint: Paint }
  | { k: 'text'; value: string; x: number; y: number; paint: TextPaint }
  | { k: 'glyphs'; rows: GlyphRow[]; paint: TextPaint }
  | { k: 'group'; options: GroupOptions; children: SceneNode[] }
  | { k: 'use'; matrix: Matrix; children: SceneNode[] }
  | { k: 'finish'; replay: (s: Surface) => void; key: string }

const circlePath = (x: number, y: number, r: number) =>
  `M${num(x - r)} ${num(y)}A${num(r)} ${num(r)} 0 1 1 ${num(x + r)} ${num(y)}A${num(r)} ${num(r)} 0 1 1 ${num(x - r)} ${num(y)}Z`

function rectPath(x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.min(radius, w / 2, h / 2)
  if (r <= 0) return `M${num(x)} ${num(y)}H${num(x + w)}V${num(y + h)}H${num(x)}Z`
  const arc = (ex: number, ey: number) => `A${num(r)} ${num(r)} 0 0 1 ${num(ex)} ${num(ey)}`
  return `M${num(x + r)} ${num(y)}H${num(x + w - r)}${arc(x + w, y + r)}V${num(y + h - r)}${arc(x + w - r, y + h)}H${num(x + r)}${arc(x, y + h - r)}V${num(y + r)}${arc(x + r, y)}Z`
}

/** Keeps the drawing as data, so frames can be compared and turned into keyframes. */
export class SceneSurface implements Surface {
  nodes: SceneNode[] = []
  private defs = new Map<string, SceneNode[]>()

  private collect(draw: () => void): SceneNode[] {
    const outer = this.nodes
    this.nodes = []
    draw()
    const inner = this.nodes
    this.nodes = outer
    return inner
  }

  path(d: string, paint: Paint) {
    this.nodes.push({ k: 'path', d, paint })
  }
  rect(x: number, y: number, w: number, h: number, paint: Paint, radius = 0) {
    this.path(rectPath(x, y, w, h, radius), paint)
  }
  circle(x: number, y: number, r: number, paint: Paint) {
    if (r > 0) this.path(circlePath(x, y, r), paint)
  }
  text(value: string, x: number, y: number, paint: TextPaint) {
    this.nodes.push({ k: 'text', value, x, y, paint })
  }
  glyphs(rows: GlyphRow[], paint: TextPaint) {
    this.nodes.push({ k: 'glyphs', rows, paint })
  }
  group(options: GroupOptions, draw: () => void) {
    this.nodes.push({ k: 'group', options, children: this.collect(draw) })
  }
  define(id: string, draw: () => void) {
    this.defs.set(id, this.collect(draw))
  }
  use(id: string, matrix: Matrix) {
    this.nodes.push({ k: 'use', matrix, children: this.defs.get(id)! })
  }
  grain(w: number, h: number, amount: number, seed: number) {
    this.nodes.push({ k: 'finish', key: `grain${amount}`, replay: (s) => s.grain(w, h, amount, seed) })
  }
  vignette(w: number, h: number, amount: number) {
    this.nodes.push({ k: 'finish', key: `vignette${amount}`, replay: (s) => s.vignette(w, h, amount) })
  }
  glass(x: number, y: number, w: number, h: number, radius: number, _blur: number, tint: number, color: string) {
    this.rect(x, y, w, h, { fill: color, opacity: tint }, radius)
    this.rect(x, y, w, h, { stroke: '#ffffff', width: 1.5, opacity: 0.55 }, radius)
  }
}

let replayId = 0

/** Draws recorded nodes onto another surface. */
export function replay(nodes: SceneNode[], s: Surface) {
  for (const n of nodes) {
    if (n.k === 'path') s.path(n.d, n.paint)
    else if (n.k === 'text') s.text(n.value, n.x, n.y, n.paint)
    else if (n.k === 'glyphs') s.glyphs(n.rows, n.paint)
    else if (n.k === 'group') s.group(n.options, () => replay(n.children, s))
    else if (n.k === 'finish') n.replay(s)
    else {
      const id = `r${replayId++}`
      s.define(id, () => replay(n.children, s))
      s.use(id, n.matrix)
    }
  }
}
