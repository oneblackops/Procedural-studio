import { createRng, hashSeed } from '../lib/random'
import type { Matrix } from '../lib/types'

export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light' | 'difference'

export interface Paint {
  fill?: string
  stroke?: string
  width?: number
  opacity?: number
  cap?: 'butt' | 'round' | 'square'
  join?: 'miter' | 'round' | 'bevel'
  evenodd?: boolean
}

export interface TextPaint {
  family: string
  size: number
  weight: number
  italic?: boolean
  fill: string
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
  /** Registers reusable artwork; `use` stamps it. */
  define(id: string, draw: () => void): void
  use(id: string, matrix: Matrix): void
  grain(w: number, h: number, amount: number, seed: number): void
  /** Device pixels, for effects computed per pixel. Canvas only. */
  pixels?(w: number, h: number, fill: (data: Uint8ClampedArray, pw: number, ph: number, scale: number) => void): void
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
    if (p.fill && p.fill !== 'none') {
      ctx.fillStyle = p.fill
      ctx.fill(path, p.evenodd ? 'evenodd' : 'nonzero')
    }
    if (p.stroke && p.stroke !== 'none') {
      ctx.strokeStyle = p.stroke
      ctx.lineWidth = p.width ?? 1
      ctx.lineCap = p.cap ?? 'butt'
      ctx.lineJoin = p.join ?? 'miter'
      ctx.stroke(path)
    }
    ctx.globalAlpha = 1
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

  text(value: string, x: number, y: number, p: TextPaint) {
    const { ctx } = this
    ctx.font = `${p.italic ? 'italic ' : ''}${p.weight} ${p.size}px ${p.family}`
    ctx.letterSpacing = `${(p.tracking ?? 0) * p.size}px`
    ctx.textAlign = p.align
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = p.fill
    ctx.globalAlpha = p.opacity ?? 1
    ctx.fillText(value, x, y)
    ctx.globalAlpha = 1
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

  define(id: string, draw: () => void) {
    this.defs.set(id, draw)
  }

  use(id: string, matrix: Matrix) {
    this.group({ matrix }, this.defs.get(id)!)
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

  pixels(w: number, h: number, fill: (data: Uint8ClampedArray, pw: number, ph: number, scale: number) => void) {
    const layer = document.createElement('canvas')
    layer.width = Math.max(1, Math.round(w * this.scale))
    layer.height = Math.max(1, Math.round(h * this.scale))
    const ctx = layer.getContext('2d')!
    const image = ctx.createImageData(layer.width, layer.height)
    fill(image.data, layer.width, layer.height, this.scale)
    ctx.putImageData(image, 0, 0)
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

  private paint(p: Paint) {
    const stroked = p.stroke && p.stroke !== 'none'
    return (
      ` fill="${p.fill ?? 'none'}"` +
      (p.evenodd ? ' fill-rule="evenodd"' : '') +
      (stroked ? ` stroke="${p.stroke}" stroke-width="${num(p.width ?? 1)}"` : '') +
      (stroked && p.cap ? ` stroke-linecap="${p.cap}"` : '') +
      (stroked && p.join ? ` stroke-linejoin="${p.join}"` : '') +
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

  text(value: string, x: number, y: number, p: TextPaint) {
    const anchor = { left: 'start', center: 'middle', right: 'end' }[p.align]
    this.body.push(
      `<text x="${num(x)}" y="${num(y)}" font-family="${escapeXml(p.family)}" font-size="${num(p.size)}" font-weight="${p.weight}"${p.italic ? ' font-style="italic"' : ''} text-anchor="${anchor}" fill="${p.fill}"` +
        (p.tracking ? ` letter-spacing="${num(p.tracking * p.size)}"` : '') +
        (p.opacity !== undefined && p.opacity < 1 ? ` opacity="${num(p.opacity)}"` : '') +
        `>${escapeXml(value)}</text>`,
    )
  }

  private capture(draw: () => void): string {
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
      const id = `clip${this.nextId++}`
      this.defs.push(`<clipPath id="${id}"><path d="${clip}"/></clipPath>`)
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
    this.defs.push(`<g id="${id}">${this.capture(draw)}</g>`)
  }

  use(id: string, matrix: Matrix) {
    this.body.push(`<use href="#${id}" transform="matrix(${matrix.map(num).join(' ')})"/>`)
  }

  grain(w: number, h: number, amount: number, seed: number) {
    this.defs.push(
      `<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
        `<feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${seed % 1000}"/>` +
        `<feColorMatrix values="9 0 0 0 -4.5 9 0 0 0 -4.5 9 0 0 0 -4.5 0 ${num(amount)} 0 0 ${num(-amount * 0.15)}"/></filter>`,
    )
    this.body.push(`<rect width="${w}" height="${h}" filter="url(#grain)"/>`)
  }

  /** `fontCss` receives the markup and returns any @font-face rules it needs. */
  toString(w: number, h: number, fontCss: (markup: string) => string) {
    const css = fontCss(this.defs.join('') + this.body.join(''))
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
      (css ? `<style>${css}</style>` : '') +
      `<defs><clipPath id="page"><rect width="${w}" height="${h}"/></clipPath>${this.defs.join('')}</defs>` +
      `<g clip-path="url(#page)">${this.body.join('')}</g></svg>`
    )
  }
}
