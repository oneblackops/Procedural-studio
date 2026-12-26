import { contrast, luminance } from '../lib/color'
import type { Swatch } from '../lib/types'
import type { ColorSettings, Pal } from './types'

/** Whichever candidate reads best on `bg`, falling back to near-black or white. */
export function readableOn(bg: string, ...candidates: string[]): string {
  const best = [...candidates].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0]
  if (best && contrast(best, bg) >= 4.5) return best
  return contrast('#111111', bg) > contrast('#ffffff', bg) ? '#111111' : '#ffffff'
}

/** The first two swatches are the neutrals; the rest are colours. */
export function makePal(palette: Swatch[], choice: ColorSettings, auto: 'dark' | 'light' | 'accent'): Pal {
  const byId = (id: string) => palette.find((c) => c.id === id)?.color
  const neutrals = palette.slice(0, 2).map((c) => c.color).sort((a, b) => luminance(a) - luminance(b))
  let dark = neutrals[0]
  let light = neutrals[1] ?? neutrals[0]
  if (contrast(dark, light) < 3) {
    if (luminance(dark) > 0.2) dark = '#161616'
    else light = '#ffffff'
  }
  const accents = palette.slice(2).map((c) => c.color)
  const firstAccent = byId(choice.accentId) ?? accents[0] ?? light
  const ground = byId(choice.groundId) ?? { dark, light, accent: firstAccent }[auto]
  const rest = accents.filter((c) => c !== ground)
  const picked = byId(choice.accentId)
  const accent = picked && picked !== ground ? picked : (rest[0] ?? readableOn(ground, dark, light))
  return {
    ground, dark, light, accent,
    fg: readableOn(ground, dark, light),
    colors: [...new Set([accent, ...rest])],
  }
}
