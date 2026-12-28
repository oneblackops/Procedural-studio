import type { Asset, Swatch } from '../lib/types'
import type { Blend, Surface } from './surface'

export const ASPECTS = {
  square: { label: '1:1', name: 'Square', w: 1080, h: 1080 },
  poster: { label: '4:5', name: 'Poster', w: 1080, h: 1350 },
  story: { label: '9:16', name: 'Story', w: 1080, h: 1920 },
  landscape: { label: '16:9', name: 'Landscape', w: 1920, h: 1080 },
} as const
export type AspectId = keyof typeof ASPECTS | 'custom'

export interface CanvasSettings {
  aspect: AspectId
  customW: number
  customH: number
  grain: number
  vignette: number
  /** Border width as a share of the shorter side. */
  frame: number
  frameId: string
}

export const MIN_SIDE = 200
export const MAX_SIDE = 4000

export function canvasSize(c: CanvasSettings): { w: number; h: number } {
  return c.aspect === 'custom' ? { w: c.customW, h: c.customH } : ASPECTS[c.aspect]
}

/** The engines offered in Tabs 1 and 2. */
export const ENGINE_IDS = [
  'hand', 'grid', 'particles', 'field', 'halftone', 'woven', 'mosaic', 'painterly', 'warped', 'ascii', 'mesh', 'type', 'sorting',
  'sunburst', 'ribbons', 'bubbles', 'wireframe', 'optical',
] as const
/** The 3D Studio's object is kept like any engine, so text, presets and motion treat it the same. */
export const SOLID = 'solid'
export const MODE_IDS = [...ENGINE_IDS, SOLID] as const
export type ModeId = (typeof MODE_IDS)[number]

export type FontId = 'serif' | 'sans' | 'mono'
export type Align = 'left' | 'center' | 'right'

/** Words, typeface, colours and box: shared by every engine and tab. */
export interface CopySettings {
  headline: string
  sub: string
  /** One tag per line. */
  tags: string
  /** A FontId, or `custom:Family Name` for installed and uploaded fonts. */
  font: string
  /** 0 picks a sensible weight for the font. */
  weight: number
  italic: boolean
  /** Colour of the words: 'auto', a swatch id, or a hex code. */
  inkId: string
  /** The box behind the words, for Panel, Card, Glass and Banner. Colour as above. */
  boxId: string
  /** Below 0 is automatic: solid, or a light frost for Glass. */
  boxOpacity: number
  /** Size as a share of the page. 0 fits the words. */
  boxW: number
  boxH: number
}

/** Smallest text box, as shares of the page. */
export const MIN_BOX = { w: 0.1, h: 0.05 }

/** How the words sit on the canvas: kept per engine. */
export interface LayoutSettings {
  /** 'none' hides the words, the brand mark and every label, leaving only the artwork. */
  style: 'none' | 'free' | 'panel' | 'card' | 'glass' | 'banner'
  /** How lines sit inside the block. */
  align: Align
  /** Where the block sits on the page, then a nudge as a share of the page. */
  across: Align
  position: 'top' | 'middle' | 'bottom'
  x: number
  y: number
  /** Widest the block may be, relative to its natural limit. */
  width: number
  size: number
  /** Card corner radius, as a share of the shorter side. */
  corner: number
  /** Short rules above and below the subheadline. */
  rule: boolean
}

export type TextSettings = CopySettings & LayoutSettings & {
  /** Set while a banner's height is animated, so the engine keeps the whole page throughout. */
  float?: boolean
}

export interface BrandSettings {
  drive: 'none' | 'hero' | 'mask' | 'tile' | 'repel' | 'scatter' | 'stamp'
  scale: number
  opacity: number
  rotate: number
  x: number
  y: number
  blend: Blend
  color: 'original' | 'palette' | 'single'
  tintId: string
  /** Repulsion only: clear distance, and whether the brand itself is drawn. */
  clearance: number
  showBrand: boolean
}

export interface ColorSettings {
  /** 'auto', 'none' for transparent, or a swatch id. */
  groundId: string
  accentId: string
}

/** Effects over the finished picture, shared by every engine and tab. Vector formats leave them out. */
export interface FxSettings {
  /** Halftone and dither. */
  screen: boolean
  mode: 'bayer4' | 'bayer8' | 'floyd' | 'dots' | 'lines'
  /** Size of one dot, in poster units. */
  size: number
  angle: number
  contrast: number
  /** -1 to 1: moves tones towards the dark or the light colour. */
  threshold: number
  mix: number
  color: 'mono' | 'palette'
  /** 'auto', a swatch id, or a hex code. */
  darkId: string
  lightId: string
  /** Chromatic aberration. */
  split: boolean
  /** Furthest a channel moves, in poster units. */
  shift: number
  direction: 'radial' | 'linear'
  splitAngle: number
  /** How far the sharp centre reaches. 0 splits the whole picture. */
  falloff: number
}

export type ParamValue = number | boolean | string | number[]
export type Params = Record<string, ParamValue>

/** Everything that determines a poster, apart from the brand artwork. */
export interface PosterDoc {
  mode: ModeId
  params: Params
  text: TextSettings
  brand: BrandSettings
  colors: ColorSettings
  canvas: CanvasSettings
  fx: FxSettings
  seed: number
  palette: Swatch[]
  /** Another design to use as the backdrop. 3D Studio only. */
  behind?: PosterDoc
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

export interface ToneOptions {
  source: string
  contrast: number
  invert: boolean
  /** Feature size for procedural sources, picture size for the brand. */
  scale: number
  angle: number
  phase: number
}

/** 0 leaves the ground bare, 1 is solid ink. */
export type Tone = (x: number, y: number) => number

export interface RenderEnv {
  s: Surface
  /** Size of the area the engine fills, after any frame or banner. */
  W: number
  H: number
  /** Shorter side, the unit for sizes that should match across formats. */
  U: number
  seed: number
  pal: Pal
  palette: Swatch[]
  asset: Asset | null
  text: TextSettings
  /** Text style is Hidden: engines leave out their labels and numbers too. */
  hidden: boolean
  brand: BrandSettings
  /** Where the text block will sit, so engines can leave room for it. */
  textRect: Rect | null
  /** Size of the brand stamp, or 0 when the brand is not a stamp. */
  stampSize: number
  /** Draws the stamp centred on a point; `on` is the colour behind it. */
  stamp(cx: number, cy: number, on: string, size?: number): void
  /** The brand should replace the engine's own dots, tiles or nodes. */
  tiling: boolean
  /** Draws the brand as a small mark in an engine colour. */
  glyph(x: number, y: number, size: number, color: string, turn?: number): void
  repelling: boolean
  /** Moves a point out of the brand's way. Leaves it alone unless repelling. */
  push(x: number, y: number): [number, number]
  /** True where a line would run underneath the brand, and should stop. */
  blocked(x: number, y: number): boolean
  /** Signed distance to the brand's outline in page units, negative inside. Null without a brand. */
  brandDistance: ((x: number, y: number) => number) | null
  tone(options: Partial<ToneOptions> & { source: string }): Tone
  /** Colour of the brand picture at a point, for engines that sample it. */
  brandColor(x: number, y: number, scale: number): string | null
  /** Fills the page with the design chosen as the backdrop, if there is one. */
  drawBehind(): void
  /** The background is transparent, so engines should not paint one. */
  clear: boolean
}

type KeysOf<P, V> = { [K in keyof P]: P[K] extends V ? K : never }[keyof P] & string

interface Base { label: string; when?: (p: never) => boolean }
export type Control = Base & (
  | {
    type: 'slider'; key: string; min: number; max: number; step?: number; unit?: string
    /** 0 and 1 look identical, so motion can run through it forever. */
    cyclic?: boolean
    /** A full circle that motion only ever turns through at a steady pace. */
    endless?: boolean
  }
  | { type: 'toggle'; key: string }
  | { type: 'choice'; key: string; options: { value: string; label: string }[]; columns?: number }
  | { type: 'text'; key: string }
  | { type: 'swatch'; key: string }
  | { type: 'heading' }
)

/** Typed builders, so a control can only name a parameter that exists. */
export function ui<P>() {
  type When = (p: P) => boolean
  return {
    slider: (key: KeysOf<P, number>, label: string, min: number, max: number, step = 1, when?: When, unit?: string): Control =>
      ({ type: 'slider', key, label, min, max, step, when, unit }),
    cycle: (key: KeysOf<P, number>, label: string, when?: When): Control =>
      ({ type: 'slider', key, label, min: 0, max: 1, step: 0.01, cyclic: true, when }),
    turn: (key: KeysOf<P, number>, label: string, when?: When): Control =>
      ({ type: 'slider', key, label, min: -180, max: 180, step: 1, unit: '°', cyclic: true, endless: true, when }),
    toggle: (key: KeysOf<P, boolean>, label: string, when?: When): Control => ({ type: 'toggle', key, label, when }),
    choice: (key: KeysOf<P, string>, label: string, options: Record<string, string>, columns?: number, when?: When): Control =>
      ({ type: 'choice', key, label, columns, when, options: Object.entries(options).map(([value, name]) => ({ value, label: name })) }),
    text: (key: KeysOf<P, string>, label: string, when?: When): Control => ({ type: 'text', key, label, when }),
    swatch: (key: KeysOf<P, string>, label: string, when?: When): Control => ({ type: 'swatch', key, label, when }),
    heading: (label: string, when?: When): Control => ({ type: 'heading', label, when }),
  }
}

export type CurveId = 'sine' | 'spring' | 'step' | 'ease' | 'linear'

/** One driver: a curve assigned to a parameter. */
export interface Track {
  id: string
  /** 'p:key' for an engine parameter, 'brand.scale' and similar, or 'seed'. */
  target: string
  curve: CurveId
  /** Share of the parameter's range to travel. Negative reverses. */
  amount: number
  /** Whole cycles per loop, or steps per loop for the step curve. */
  rate: number
}

export interface Effect<P = Params> {
  label: string
  /** SVG export is offered only when every mark is a vector. */
  vector: boolean
  /** Per-pixel engines need a cheaper preview. */
  slow?: boolean
  /** Set false when the marks have no Lottie equivalent. */
  lottie?: boolean
  defaults: P
  layout: Partial<LayoutSettings>
  usesTags?: boolean
  /** Draws its own marks with the brand when the brand is the tile. */
  tiles?: boolean
  /** Bends around the brand; other engines leave clear space instead. */
  repels?: boolean
  /** True when the engine is already showing the brand itself. */
  showsBrand?: (p: P) => boolean
  /** True when the engine sets the words itself, so no text block is placed on top. */
  holdsText?(env: Pick<RenderEnv, 'asset' | 'brand' | 'text'>, p: P): boolean
  controls: Control[]
  motion: Omit<Track, 'id'>[]
  ground(p: P): 'dark' | 'light' | 'accent'
  render(env: RenderEnv, p: P): void
  /** Labels and frames, drawn above the brand. */
  overlay?(env: RenderEnv, p: P): void
}
