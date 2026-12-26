import type { BrandSettings, Effect, ModeId, TextSettings } from '../../poster/types'
import { dipole } from './dipole'
import { halftone } from './halftone'
import { handDrawn } from './handDrawn'
import { mosaic } from './mosaic'
import { painterly } from './painterly'
import { particles } from './particles'
import { perspective } from './perspective'
import { woven } from './woven'

export const EFFECTS: { [M in ModeId]: Effect<M> } = {
  hand: handDrawn, perspective, particles, dipole, halftone, woven, mosaic, painterly,
}

export const MODE_IDS = Object.keys(EFFECTS) as ModeId[]

const TEXT: TextSettings = {
  show: true, headline: '', sub: '', tags: '', font: 'sans', weight: 0, italic: false, align: 'left', position: 'middle', size: 1, panel: false,
}

const BRAND: BrandSettings = {
  placement: 'none', scale: 1, opacity: 1, rotate: 0, x: 0, y: 0, blend: 'normal', color: 'original', tintId: 's0',
}

export const defaultText = (mode: ModeId): TextSettings => ({ ...TEXT, ...EFFECTS[mode].text })
export const defaultBrand = (mode: ModeId): BrandSettings => ({ ...BRAND, ...EFFECTS[mode].brand })
