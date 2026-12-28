import { EFFECTS } from '../components/effects'
import { mixHex } from '../lib/color'
import { multiply, rotate, scale, translate } from '../lib/geometry'
import type { Asset, Matrix } from '../lib/types'
import { embeddedFontCss } from '../state/fontStore'
import { drawAsset, drawHero, drawRepeats, glyphDrawer } from './brand'
import { makePal } from './colors'
import { applyFx, fxOn } from './fx'
import { brandMatrix, makeDistance, makePush, makeTone, pictureColor, silhouettePath } from './sampler'
import { CanvasSurface, SvgSurface, type Surface } from './surface'
import { placeBanner, placeText } from './text'
import { canvasSize, type BrandSettings, type PosterDoc, type RenderEnv } from './types'

export function posterPal(doc: PosterDoc) {
  return makePal(doc.palette, doc.colors, EFFECTS[doc.mode].ground(doc.params))
}

/** How much of the page the brand spans when it leads the composition. */
const SHARE = { hero: 0.6, mask: 0.9, repel: 0.5 }

/**
 * The role the brand actually plays. The Hidden text style switches every role off,
 * so only the engine's own artwork is drawn.
 */
function driveOf({ brand, text }: PosterDoc, asset: Asset | null): BrandSettings['drive'] {
  if (!asset) return 'none'
  return text.style === 'none' ? 'none' : brand.drive
}

/** Page inside the frame, and the banner that takes a strip of it. */
function pageOf(doc: PosterDoc, asset: Asset | null) {
  const { w, h } = canvasSize(doc.canvas)
  const { brand, text } = doc
  const pal = posterPal(doc)
  const drive = driveOf(doc, asset)
  const shown = EFFECTS[doc.mode].showsBrand?.(doc.params) ?? false
  const frame = doc.canvas.frame * Math.min(w, h)
  const W = w - frame * 2
  const H = h - frame * 2
  const U = Math.min(W, H)
  const stampSize = drive === 'stamp' && !shown ? U * 0.14 * brand.scale : 0
  const banner = text.style === 'banner' ? placeBanner({ W, H, U, text, stampSize, pal, palette: doc.palette }, EFFECTS[doc.mode].vector === false) : null
  const strip = banner?.docked ? banner.rect.h : 0
  const top = text.position === 'top' ? strip : 0
  return { w, h, W, H, U, frame, pal, drive, shown, stampSize, banner, strip, top }
}

/** Where the engine draws, in canvas units, for handles laid over the preview. */
export function engineArea(doc: PosterDoc, asset: Asset | null) {
  const { W, H, U, frame, strip, top } = pageOf(doc, asset)
  return { x: frame, y: frame + top, w: W, h: H - strip, U }
}

/** Size of the box behind the words, as shares of the page. Null when there is none. */
export function textBoxSize(doc: PosterDoc, asset: Asset | null) {
  const { W, H, U, pal, stampSize, banner } = pageOf(doc, asset)
  const placed = banner ?? placeText({ W, H, U, text: doc.text, stampSize, pal, palette: doc.palette }, false)
  return placed && { w: placed.rect.w / W, h: placed.rect.h / H }
}

const backdrops = new WeakMap<PosterDoc, { asset: Asset | null; scale: number; canvas: HTMLCanvasElement }>()

/** Kept between frames: only the 3D object in front of it moves. */
function backdrop(doc: PosterDoc, asset: Asset | null, scale: number) {
  const known = backdrops.get(doc)
  if (known && known.asset === asset && known.scale >= scale * 0.99) return known.canvas
  const canvas = document.createElement('canvas')
  // Rounded up, so a preview adjusting its sharpness does not redraw it at every step.
  const kept = 2 ** Math.ceil(Math.log2(scale))
  renderToCanvas(canvas, doc, asset, kept)
  backdrops.set(doc, { asset, scale: kept, canvas })
  return canvas
}

export function renderPoster(s: Surface, doc: PosterDoc, asset: Asset | null) {
  const { brand, seed, palette, params, text } = doc
  const effect = EFFECTS[doc.mode]
  const { w, h, W, H, U, frame, pal, drive, shown, stampSize, banner, strip, top } = pageOf(doc, asset)
  let stampDrawn = false

  const env: RenderEnv = {
    s, W, H: H - strip, U, seed, pal, palette, asset, text, brand,
    hidden: text.style === 'none',
    clear: doc.colors.groundId === 'none',
    textRect: null,
    stampSize,
    stamp(cx, cy, on, size = stampSize) {
      if (!asset || !stampSize) return
      stampDrawn = true
      const tint = palette.find((c) => c.id === brand.tintId)?.color
      const matrix = multiply(
        translate(cx + brand.x * W, cy + brand.y * H),
        multiply(rotate(brand.rotate), scale(size / Math.max(asset.width, asset.height))),
      )
      s.group({ matrix, opacity: brand.opacity, blend: brand.blend }, () => drawAsset(s, asset, on, pal, brand.color, tint))
    },
    tiling: drive === 'tile' && effect.tiles === true,
    glyph: () => {},
    repelling: drive === 'repel' && effect.repels === true,
    push: (x, y) => [x, y],
    blocked: () => false,
    brandDistance: null,
    tone: (o) => makeTone(env, { contrast: 1, invert: false, scale: 1, angle: 90, phase: 0, ...o }),
    brandColor: (x, y, zoom) => pictureColor(env, x, y, zoom),
    drawBehind() {
      const { behind } = doc
      if (!behind) return
      const k = Math.max(W / w, env.H / h)
      s.picture?.((W - w * k) / 2, (env.H - h * k) / 2, w * k, h * k, (_pw, _ph, scale) => backdrop(behind, asset, scale * k))
    },
  }
  const words = banner || effect.holdsText?.(env, params) ? null : placeText(env, effect.vector === false)
  env.textRect = words?.rect ?? (banner && !strip ? banner.rect : null)
  if (asset) {
    env.glyph = glyphDrawer(env, asset)
    // Measured only if an engine asks.
    let distance: ReturnType<typeof makeDistance> | null = null
    env.brandDistance = (x, y) => (distance ??= makeDistance(asset, brandMatrix(env, asset, SHARE.mask)))(x, y)
  }

  const engine = () => {
    let matrix: Matrix | null = null
    if (asset && (drive === 'hero' || drive === 'mask' || drive === 'repel')) matrix = brandMatrix(env, asset, SHARE[drive])
    if (matrix && asset && drive === 'mask') {
      const clip = silhouettePath(asset, matrix)
      // A slight lift keeps the shape readable where the engine is sparse.
      if (doc.colors.groundId !== 'none') s.path(clip, { fill: mixHex(pal.ground, pal.fg, 0.07) })
      s.group({ clip }, () => {
        effect.render(env, params)
        effect.overlay?.(env, params)
      })
      return
    }
    if (matrix && asset && env.repelling) Object.assign(env, makePush(asset, matrix, Math.max(1, brand.clearance * U)))
    effect.render(env, params)
    if (matrix && asset && drive === 'repel') {
      if (!env.repelling) {
        s.path(silhouettePath(asset, matrix), { fill: pal.ground, stroke: pal.ground, width: brand.clearance * U * 2, join: 'round' })
      }
      if (brand.showBrand) drawHero(env, asset, matrix)
    } else if (matrix && asset && !shown) drawHero(env, asset, matrix)
    else if (asset && drive === 'tile' && !env.tiling) drawRepeats(env, asset, false)
    else if (asset && drive === 'scatter') drawRepeats(env, asset, true)
    effect.overlay?.(env, params)
  }

  const page = () => {
    if (doc.colors.groundId !== 'none') s.rect(0, 0, W, H, { fill: pal.ground })
    if (banner && strip) {
      const clip = `M0 0H${W}V${env.H}H0Z`
      s.group({ matrix: translate(0, top), clip }, engine)
    } else engine()
    banner?.draw(env)
    words?.draw(env)

    // With no card to sit in, the stamp becomes a seal in the corner.
    if (stampSize && !stampDrawn) {
      const r = stampSize * 0.85
      const [near, right, low] = [U * 0.07 + r, W - U * 0.07 - r, H - U * 0.07 - r]
      const t = words?.rect
      const clear = ([x, y]: number[]) => !t || x + r < t.x || x - r > t.x + t.w || y + r < t.y || y - r > t.y + t.h
      const [cx, cy] = [[right, low], [near, low], [right, near], [near, near]].find(clear) ?? [right, low]
      const fill = pal.ground === pal.light ? pal.dark : pal.light
      s.circle(cx + brand.x * W, cy + brand.y * H, r, { fill })
      env.stamp(cx, cy, fill)
    }
    if (doc.canvas.vignette > 0) s.vignette(W, H, doc.canvas.vignette)
  }

  if (frame > 0) {
    s.group({ matrix: translate(frame, frame), clip: `M0 0H${W}V${H}H0Z` }, page)
    const color = palette.find((c) => c.id === doc.canvas.frameId)?.color ?? (pal.ground === pal.light ? pal.dark : pal.light)
    s.path(`M0 0H${w}V${h}H0ZM${frame} ${frame}V${h - frame}H${w - frame}V${frame}Z`, { fill: color })
  } else page()
  if (doc.canvas.grain > 0) s.grain(w, h, doc.canvas.grain, seed)
}

/** Renders at `pixelScale` device pixels per poster unit. */
export function renderToCanvas(canvas: HTMLCanvasElement, doc: PosterDoc, asset: Asset | null, pixelScale: number) {
  const { w, h } = canvasSize(doc.canvas)
  canvas.width = Math.max(1, Math.round(w * pixelScale))
  canvas.height = Math.max(1, Math.round(h * pixelScale))
  // Post-FX reads every pixel back, which is far cheaper when the canvas is not kept on the graphics card.
  const ctx = canvas.getContext('2d', { willReadFrequently: fxOn(doc.fx) })
  if (!ctx) throw new Error('The browser could not create an image this large.')
  // Whole pixels rarely match the page's shape exactly. Covering both sides leaves no unpainted line at an edge.
  const scale = Math.max(canvas.width / w, canvas.height / h)
  renderPoster(new CanvasSurface(ctx, scale), doc, asset)
  // The one place Post-FX is applied, so previews and every raster export show the same pixels.
  applyFx(ctx, scale, doc.fx, posterPal(doc), doc.palette)
}

export function renderToSvg(doc: PosterDoc, asset: Asset | null): string {
  const { w, h } = canvasSize(doc.canvas)
  const surface = new SvgSurface()
  renderPoster(surface, doc, asset)
  return surface.toString(w, h, embeddedFontCss)
}
