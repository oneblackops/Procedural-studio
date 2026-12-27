export type Pt = [number, number]

/** Paths are normalised to absolute M / L / C segments before anything touches them. */
export type Seg =
  | { k: 'M' | 'L'; p: [number, number] }
  | { k: 'C'; p: [number, number, number, number, number, number] }

/** [a, b, c, d, e, f] exactly as in SVG's matrix(). */
export type Matrix = [number, number, number, number, number, number]

export type ShapeRole =
  | 'shape' // ordinary vector shape
  | 'ink' // the drawn line of a traced sketch, always filled solid
  | 'region' // an area enclosed by sketch lines, filled but not outlined

export interface Shape {
  segs: Seg[]
  fill: string | null
  stroke: string | null
  /** In artwork units. */
  strokeWidth?: number
  /** Shapes that share a key receive the same palette colour. */
  colorKey: number
  role: ShapeRole
}

/** Artwork centred on the origin, longest side ART_SIZE. */
export interface Asset {
  shapes: Shape[]
  width: number
  height: number
  notes: string[]
  /** The original picture, for uploads that were traced. */
  image?: HTMLImageElement
}

export type AssetSource =
  | { kind: 'svg'; name: string; text: string; sample?: boolean }
  | { kind: 'raster'; name: string; dataUrl: string }
  | { kind: 'text'; name: string; text: string; font: string; weight: number; italic: boolean }

export interface ImportOptions {
  removeBackground: boolean
  traceMode: 'ink' | 'color'
  inkBias: number
  invert: boolean
  fillEnclosed: boolean
  colors: number
  smoothing: number
  speckle: number
}

export interface Swatch {
  id: string
  color: string
}

export type FillStyle =
  | 'hachure' | 'cross-hatch' | 'zigzag' | 'zigzag-line' | 'dots' | 'dashed' | 'solid' | 'none'

export type LayoutMode = 'single' | 'mirror-x' | 'mirror-y' | 'quad' | 'radial' | 'grid'

export interface VectorSettings {
  roughness: number
  bowing: number
  wobble: number
  wobbleScale: number
  /** 0 to 1, moves the wobble through one seamless loop. */
  wobblePhase: number
  outline: boolean
  strokeWidth: number
  doubleStroke: boolean
  fillStyle: FillStyle
  hachureGap: number
  hachureAngle: number
  fillWeight: number
  backing: boolean
  backingTint: number
  colorMode: 'palette' | 'shuffle' | 'original'
  outlineColor: string
  /** Reserved even when the paper is hidden, so fills do not shift. */
  paper: string
  layout: LayoutMode
  zoom: number
  spacing: number
  radialCount: number
  radialRadius: number
  cols: number
  rows: number
  alternateFlip: boolean
  rotate: number
  scatter: number
  redrawCopies: boolean
}
