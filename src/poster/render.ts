import { EFFECTS } from '../components/effects'
import { multiply, rotate, scale, translate } from '../lib/geometry'
import type { Asset } from '../lib/types'
import { embeddedFontCss } from '../state/fontStore'
import { drawAsset, drawBrand } from './brand'
import { makePal, readableOn } from './colors'
import { CanvasSurface, SvgSurface, type Surface } from './surface'
import { drawFreeText, layoutFreeText } from './text'
import { ASPECTS, type Effect, type ModeId, type PosterDoc, type RenderEnv } from './types'

export function posterPal(doc: PosterDoc) {
  const effect = EFFECTS[doc.mode] as Effect<ModeId>
  const colors = doc.mode === 'hand' ? { groundId: doc.params.paperId, accentId: 'auto' } : doc.colors
  return makePal(doc.palette, colors, effect.ground(doc.params))
}

export function renderPoster(s: Surface, doc: PosterDoc, asset: Asset | null) {
  const { w: W, h: H } = ASPECTS[doc.aspect]
  const U = Math.min(W, H)
  const { text, brand, seed, palette } = doc
  const effect = EFFECTS[doc.mode] as Effect<ModeId>
  const pal = posterPal(doc)
  const stamped = brand.placement === 'stamp' && asset !== null
  let stampDrawn = false

  const env: RenderEnv = {
    s, W, H, U, seed, pal, palette, asset, text, brand,
    textRect: null,
    stampSize: stamped ? U * 0.14 * brand.scale : 0,
    stamp(cx, cy, on, size = env.stampSize) {
      if (!stamped) return
      stampDrawn = true
      const tint = palette.find((c) => c.id === brand.tintId)?.color
      const matrix = multiply(
        translate(cx + brand.x * W, cy + brand.y * H),
        multiply(rotate(brand.rotate), scale(size / Math.max(asset.width, asset.height))),
      )
      s.group({ matrix, opacity: brand.opacity, blend: brand.blend }, () => drawAsset(s, asset, on, pal, brand.color, tint))
    },
  }
  env.textRect = layoutFreeText(env)?.rect ?? null

  effect.render(env, doc.params)
  if (asset && !stamped && brand.placement !== 'none') drawBrand(s, asset, brand, pal, palette, W, H, seed)
  effect.overlay?.(env, doc.params)
  if (effect.textStyle === 'free') drawFreeText(env, readableOn(pal.ground, pal.dark, pal.light), text.panel ? pal.ground : null)

  // With no card to sit in, the stamp becomes a seal in the corner.
  if (stamped && !stampDrawn) {
    const r = env.stampSize * 0.85
    const right = text.align === 'right' && text.position === 'bottom'
    const cx = right ? U * 0.07 + r : W - U * 0.07 - r
    const cy = H - U * 0.07 - r
    const fill = pal.ground === pal.light ? pal.dark : pal.light
    s.circle(cx + brand.x * W, cy + brand.y * H, r, { fill })
    env.stamp(cx, cy, fill)
  }
  if (doc.grain > 0) s.grain(W, H, doc.grain, seed)
}

/** Renders at `pixelScale` device pixels per poster unit. */
export function renderToCanvas(canvas: HTMLCanvasElement, doc: PosterDoc, asset: Asset | null, pixelScale: number) {
  const { w, h } = ASPECTS[doc.aspect]
  canvas.width = Math.max(1, Math.round(w * pixelScale))
  canvas.height = Math.max(1, Math.round(h * pixelScale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The browser could not create an image this large.')
  renderPoster(new CanvasSurface(ctx, canvas.width / w), doc, asset)
}

export function renderToSvg(doc: PosterDoc, asset: Asset | null): string {
  const { w, h } = ASPECTS[doc.aspect]
  const surface = new SvgSurface()
  renderPoster(surface, doc, asset)
  return surface.toString(w, h, embeddedFontCss)
}
