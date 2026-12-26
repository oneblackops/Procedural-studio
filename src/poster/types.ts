import type { Asset, AssetSource, ImportOptions, Swatch, VectorSettings } from '../lib/types'
import type { Blend, Surface } from './surface'

export const ASPECTS = {
  square: { label: '1:1', name: 'Square', w: 1080, h: 1080 },
  poster: { label: '4:5', name: 'Poster', w: 1080, h: 1350 },
  story: { label: '9:16', name: 'Story', w: 1080, h: 1920 },
  landscape: { label: '16:9', name: 'Landscape', w: 1920, h: 1080 },
} as const
export type AspectId = keyof typeof ASPECTS

export type FontId = 'serif' | 'sans' | 'mono'
export type Align = 'left' | 'center' | 'right'

export interface TextSettings {
  show: boolean
  headline: string
  sub: string
  /** One tag per line. */
  tags: string
  /** A FontId, or `custom:Family Name` for installed and uploaded fonts. */
  font: string
  /** 0 picks a sensible weight for the font. */
  weight: number
  italic: boolean
  align: Align
  position: 'top' | 'middle' | 'bottom'
  size: number
  /** Solid panel behind free-standing text. */
  panel: boolean
}

export interface BrandSettings {
  placement: 'none' | 'hero' | 'tile' | 'scatter' | 'stamp'
  scale: number
  opacity: number
  rotate: number
  x: number
  y: number
  blend: Blend
  color: 'original' | 'palette' | 'single'
  tintId: string
}

export interface ColorSettings {
  groundId: string
  accentId: string
}

export interface Params {
  hand: VectorSettings
  perspective: {
    vanishX: number; vanishY: number; depth: number; spacing: number; rays: number; lineOpacity: number
    sparkles: number; sparkleSize: number; showTags: boolean; tagSize: number; banner: number; frame: number
  }
  particles: {
    waves: number; rows: number; density: number; amplitude: number; frequency: number; spread: number
    dotSize: number; jitter: number; colorShare: number; boxes: number; nodes: boolean
  }
  dipole: {
    lines: number; growth: number; hole: number; segment: number; gap: number; thickness: number
    highlight: number; multicolor: boolean; outline: boolean; outlineOpacity: number; rotate: number
  }
  halftone: {
    style: 'circles' | 'stripes'
    source: 'texture' | 'brand'; screen: 'dots' | 'bayer'
    rows: number; cols: number; gap: number; jitter: number; halves: number; scramble: number
    pitch: number; contrast: number; textureScale: number; invert: boolean; multicolor: boolean
    stripes: number; amplitude: number; wavelength: number; thickness: number; fray: number; bristles: number
    colors: number; gutter: number; gutterX: number; corner: number
  }
  woven: {
    columns: number; band: number; coloring: 'bands' | 'segments'; crossing: 'multiply' | 'mix' | 'weave'
    cutout: boolean; cutCols: number; cutRows: number
  }
  mosaic: {
    formation: 'emblem' | 'bars' | 'scatter'; tile: number; density: number; inset: number; corner: number
    glow: boolean; outline: boolean; grid: number; connectors: boolean
  }
  painterly: {
    bands: number; flow: number; fray: number; grass: number; patches: number; splatter: number; scale: number
    colors: number; corner: number; divider: boolean
  }
}
export type ModeId = keyof Params

/** Everything that determines a poster, apart from the uploaded artwork. */
export type PosterDoc = {
  [M in ModeId]: {
    mode: M; params: Params[M]; text: TextSettings; brand: BrandSettings; colors: ColorSettings
    aspect: AspectId; grain: number; seed: number; palette: Swatch[]
  }
}[ModeId]

/** A self-contained snapshot for the Motion studio. */
export interface MotionHandoff {
  doc: PosterDoc
  source: AssetSource
  importOptions: ImportOptions
  sentAt: number
}

export interface Pal {
  ground: string
  /** Readable on the ground. */
  fg: string
  accent: string
  /** Accent first, never includes the ground. Never empty. */
  colors: string[]
  dark: string
  light: string
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface RenderEnv {
  s: Surface
  W: number
  H: number
  /** Shorter side, the unit for sizes that should match across formats. */
  U: number
  seed: number
  pal: Pal
  palette: Swatch[]
  asset: Asset | null
  text: TextSettings
  brand: BrandSettings
  /** Where free-standing text will sit, so effects can leave room for it. */
  textRect: Rect | null
  /** Size of the brand stamp, or 0 when the brand is not placed as a stamp. */
  stampSize: number
  /** Draws the stamp centred on a point; `on` is the colour behind it. */
  stamp(cx: number, cy: number, on: string, size?: number): void
}

type SliderKeys<P> = { [K in keyof P]: P[K] extends number ? K : never }[keyof P]
type ToggleKeys<P> = { [K in keyof P]: P[K] extends boolean ? K : never }[keyof P]
type ChoiceKeys<P> = { [K in keyof P]: P[K] extends number | boolean ? never : K }[keyof P]

export type Control<P> = { label: string; when?: (p: P) => boolean } & (
  | { type: 'slider'; key: SliderKeys<P>; min: number; max: number; step?: number; unit?: string }
  | { type: 'toggle'; key: ToggleKeys<P> }
  | { type: 'choice'; key: ChoiceKeys<P>; options: { value: string; label: string }[]; columns?: number }
)

export interface Effect<M extends ModeId = ModeId> {
  id: M
  label: string
  /** SVG export is offered only when every mark is a vector. */
  vector: boolean
  defaults: Params[M]
  text: Partial<TextSettings>
  brand?: Partial<BrandSettings>
  /** What the text settings drive in this mode. */
  textStyle: 'free' | 'card' | 'banner' | 'cutout'
  usesTags?: boolean
  controls: Control<Params[M]>[]
  ground(params: Params[M]): 'dark' | 'light' | 'accent'
  render(env: RenderEnv, params: Params[M]): void
  /** Cards and labels, drawn above the brand artwork. */
  overlay?(env: RenderEnv, params: Params[M]): void
}
