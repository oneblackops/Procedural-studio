import sampleSvg from '../assets/sample.svg?raw'
import { EFFECTS } from '../components/effects'
import { defaultTracks, FPS, newTrack, type MotionSettings } from '../components/motion/curves'
import { parseHex } from '../lib/color'
import { PRESETS, toSwatches } from '../lib/palettes'
import { MAX_SEED } from '../lib/random'
import type { AssetSource, ImportOptions, Swatch } from '../lib/types'
import { DEFAULT_FX } from '../poster/fx'
import {
  ENGINE_IDS, MAX_SIDE, MIN_BOX, MIN_SIDE, MODE_IDS, type BrandSettings, type CanvasSettings, type ColorSettings, type CopySettings, type FxSettings, type LayoutSettings,
  type ModeId, type Params, type Track,
} from '../poster/types'

export const SAMPLE: AssetSource = { kind: 'svg', name: 'Sample plant', text: sampleSvg, sample: true }

export const DEFAULT_IMPORT: ImportOptions = {
  removeBackground: true, traceMode: 'ink', inkBias: 0, invert: false, fillEnclosed: true, colors: 6, smoothing: 0.3, speckle: 20,
}

export const DEFAULT_COPY: CopySettings = {
  headline: 'Small studio. Long horizon.', sub: 'One system, endless variations.', tags: 'est. 2026\nv1.0\nbuild log\nopen beta',
  font: 'serif', weight: 0, italic: false, inkId: 'auto', boxId: 'auto', boxOpacity: -1, boxW: 0, boxH: 0,
}

export const DEFAULT_BRAND: BrandSettings = {
  drive: 'stamp', scale: 1, opacity: 1, rotate: 0, x: 0, y: 0, blend: 'normal', color: 'original', tintId: 's0', clearance: 0.08, showBrand: true,
}

const DEFAULT_CANVAS: CanvasSettings = { aspect: 'poster', customW: 1200, customH: 1500, grain: 0.15, vignette: 0, frame: 0, frameId: 'auto' }
const BASE_LAYOUT: LayoutSettings = {
  style: 'none', align: 'left', across: 'left', position: 'middle', x: 0, y: 0, width: 1, size: 1, corner: 0, rule: false,
}
export const AUTO_COLORS: ColorSettings = { groundId: 'auto', accentId: 'auto' }
/** Cards start in the middle of the page; loose words start where their lines align. */
const naturalSide = ({ style, align }: Pick<LayoutSettings, 'style' | 'align'>) => (style === 'card' || style === 'glass' ? 'center' : align)
export const defaultLayout = (mode: ModeId): LayoutSettings => {
  const own = { ...BASE_LAYOUT, ...EFFECTS[mode].layout }
  return { ...own, across: EFFECTS[mode].layout.across ?? naturalSide(own) }
}

/** Every engine keeps its own settings; words, brand and canvas are shared. */
export interface PosterState {
  mode: ModeId
  canvas: CanvasSettings
  fx: FxSettings
  copy: CopySettings
  brand: BrandSettings
  params: Record<ModeId, Params>
  layout: Record<ModeId, LayoutSettings>
  colors: Record<ModeId, ColorSettings>
}

/** The whole visual grammar: what is autosaved, and what a preset file holds. */
export interface BrandSystem {
  source: AssetSource
  importOptions: ImportOptions
  palette: Swatch[]
  seed: number
  poster: PosterState
  motion: MotionSettings
}

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T) => (options.includes(v as T) ? (v as T) : fallback)

/** Keeps known keys whose type matches. Files can be edited by hand, so nothing is trusted. */
function like<T extends object>(defaults: T, value: unknown): T {
  const raw = obj(value)
  const out = { ...defaults } as Raw
  for (const [key, fallback] of Object.entries(defaults)) {
    const v = raw[key]
    if (typeof v !== typeof fallback) continue
    if (typeof v === 'number' && !Number.isFinite(v)) continue
    if (Array.isArray(fallback)) {
      if (Array.isArray(v) && v.length <= 64 && v.every((n) => Number.isFinite(n))) out[key] = v
    } else out[key] = typeof v === 'string' ? v.slice(0, 2000) : v
  }
  return out as T
}

const swatchId = (v: unknown, special: string[], fallback: string) =>
  typeof v === 'string' && (special.includes(v) || /^s\d{1,6}$/.test(v)) ? v : fallback

/** A swatch, or any colour as a hex code. */
const colorId = (v: unknown) => (typeof v === 'string' && v.startsWith('#') && parseHex(v)) || swatchId(v, ['auto'], 'auto')

function params(mode: ModeId, value: unknown): Params {
  const { defaults, controls } = EFFECTS[mode]
  const out = like(defaults, value)
  for (const c of controls) {
    if (c.type === 'slider') {
      const v = clamp(out[c.key], c.min, c.max, defaults[c.key] as number)
      out[c.key] = (c.step ?? 1) >= 1 && c.unit !== '°' ? Math.round(v) : v
    } else if (c.type === 'choice') out[c.key] = oneOf(out[c.key], c.options.map((o) => o.value), defaults[c.key] as string)
    else if (c.type === 'swatch') out[c.key] = swatchId(out[c.key], ['auto'], defaults[c.key] as string)
  }
  return out
}

const perMode = <T>(make: (mode: ModeId) => T) => Object.fromEntries(MODE_IDS.map((m) => [m, make(m)])) as Record<ModeId, T>

function completePoster(value: unknown): PosterState {
  const raw = obj(value)
  const canvas = like(DEFAULT_CANVAS, raw.canvas)
  const brand = like(DEFAULT_BRAND, raw.brand)
  const copy = like(DEFAULT_COPY, raw.copy)
  const fx = like(DEFAULT_FX, raw.fx)
  return {
    mode: oneOf(raw.mode, ENGINE_IDS, 'hand'),
    canvas: {
      aspect: oneOf(canvas.aspect, ['square', 'poster', 'story', 'landscape', 'custom'], 'poster'),
      customW: Math.round(clamp(canvas.customW, MIN_SIDE, MAX_SIDE, 1200)), customH: Math.round(clamp(canvas.customH, MIN_SIDE, MAX_SIDE, 1500)),
      grain: clamp(canvas.grain, 0, 1, 0.15), vignette: clamp(canvas.vignette, 0, 1, 0), frame: clamp(canvas.frame, 0, 0.2, 0),
      frameId: swatchId(canvas.frameId, ['auto'], 'auto'),
    },
    fx: {
      ...fx, mode: oneOf(fx.mode, ['bayer4', 'bayer8', 'floyd', 'dots', 'lines'], DEFAULT_FX.mode),
      color: oneOf(fx.color, ['mono', 'palette'], 'mono'), direction: oneOf(fx.direction, ['radial', 'linear'], 'radial'),
      darkId: colorId(fx.darkId), lightId: colorId(fx.lightId),
      size: clamp(fx.size, 2, 40, DEFAULT_FX.size), angle: clamp(fx.angle, 0, 180, 45), contrast: clamp(fx.contrast, 0.2, 4, 1.2),
      threshold: clamp(fx.threshold, -1, 1, 0), mix: clamp(fx.mix, 0, 1, 1), shift: clamp(fx.shift, 0, 60, 10),
      splitAngle: clamp(fx.splitAngle, -180, 180, 0), falloff: clamp(fx.falloff, 0, 1, 0.4),
    },
    copy: {
      ...copy, weight: clamp(copy.weight, 0, 1000, 0), inkId: colorId(copy.inkId), boxId: colorId(copy.boxId),
      boxOpacity: copy.boxOpacity < 0 ? -1 : Math.min(1, copy.boxOpacity),
      boxW: copy.boxW > 0 ? clamp(copy.boxW, MIN_BOX.w, 1, 0) : 0, boxH: copy.boxH > 0 ? clamp(copy.boxH, MIN_BOX.h, 1, 0) : 0,
    },
    brand: {
      ...brand,
      drive: oneOf(brand.drive, ['none', 'hero', 'mask', 'tile', 'repel', 'scatter', 'stamp'], 'stamp'),
      blend: oneOf(brand.blend, ['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'difference'], 'normal'),
      color: oneOf(brand.color, ['original', 'palette', 'single'], 'original'), tintId: swatchId(brand.tintId, [], 's0'),
      scale: clamp(brand.scale, 0.1, 4, 1), opacity: clamp(brand.opacity, 0, 1, 1), rotate: clamp(brand.rotate, -180, 180, 0),
      x: clamp(brand.x, -0.5, 0.5, 0), y: clamp(brand.y, -0.5, 0.5, 0), clearance: clamp(brand.clearance, 0, 0.3, 0.08),
    },
    params: perMode((m) => params(m, obj(raw.params)[m])),
    layout: perMode((m) => {
      const base = defaultLayout(m)
      const x = like(base, obj(raw.layout)[m])
      const [style, align] = [
        oneOf(x.style, ['none', 'free', 'panel', 'card', 'glass', 'banner'], base.style), oneOf(x.align, ['left', 'center', 'right'], base.align),
      ]
      const saved = obj(obj(raw.layout)[m])
      return {
        style, align,
        // Saves from before placement was separate keep their look.
        across: oneOf(saved.across, ['left', 'center', 'right'], 'style' in saved || 'align' in saved ? naturalSide({ style, align }) : base.across),
        x: clamp(x.x, -0.5, 0.5, 0), y: clamp(x.y, -0.5, 0.5, 0), width: clamp(x.width, 0.35, 1.3, 1),
        position: oneOf(x.position, ['top', 'middle', 'bottom'], base.position), size: clamp(x.size, 0.4, 2.5, 1), corner: clamp(x.corner, 0, 0.1, 0), rule: x.rule,
      }
    }),
    colors: perMode((m) => {
      const x = obj(obj(raw.colors)[m])
      return { groundId: swatchId(x.groundId, ['auto', 'none'], 'auto'), accentId: swatchId(x.accentId, ['auto'], 'auto') }
    }),
  }
}

function completeMotion(value: unknown): MotionSettings {
  const raw = obj(value)
  return {
    duration: clamp(raw.duration, 1, 10, 4), fps: FPS.includes(raw.fps as number) ? (raw.fps as number) : 30,
    speed: clamp(raw.speed, 0.25, 4, 1), intensity: clamp(raw.intensity, 0, 2, 1), loop: raw.loop !== false,
    tracks: perMode((m) => {
      const list = obj(raw.tracks)[m]
      if (!Array.isArray(list)) return defaultTracks(m)
      return list.slice(0, 12).map(obj).filter((t) => typeof t.target === 'string').map((t): Track => newTrack({
        target: (t.target as string).slice(0, 60), curve: oneOf(t.curve, ['sine', 'spring', 'step', 'ease', 'linear'], 'sine'),
        amount: clamp(t.amount, -1, 1, 0.3), rate: Math.round(clamp(t.rate, 1, 24, 1)),
      }))
    }),
  }
}

function completeSource(value: unknown): AssetSource {
  const raw = obj(value)
  const name = typeof raw.name === 'string' ? raw.name.slice(0, 200) : 'Brand'
  // SVG text still goes through the importer's sanitiser before it is used.
  if (raw.kind === 'svg' && typeof raw.text === 'string' && !raw.sample) return { kind: 'svg', name, text: raw.text }
  if (raw.kind === 'raster' && typeof raw.dataUrl === 'string' && /^data:image\/(png|jpeg);base64,/.test(raw.dataUrl)) {
    return { kind: 'raster', name, dataUrl: raw.dataUrl }
  }
  if (raw.kind === 'text' && typeof raw.text === 'string') {
    return {
      kind: 'text', name: 'Wordmark', text: raw.text.slice(0, 200), font: typeof raw.font === 'string' ? raw.font.slice(0, 200) : 'sans',
      weight: clamp(raw.weight, 0, 1000, 0), italic: raw.italic === true,
    }
  }
  return SAMPLE
}

function completePalette(value: unknown): Swatch[] {
  const seen = new Set<string>()
  const list = (Array.isArray(value) ? value : []).slice(0, 12).flatMap((x): Swatch[] => {
    const { id, color } = obj(x)
    const hex = typeof color === 'string' ? parseHex(color) : null
    if (!hex || typeof id !== 'string' || !/^s\d{1,6}$/.test(id) || seen.has(id)) return []
    seen.add(id)
    return [{ id, color: hex }]
  })
  return list.length ? list : toSwatches(PRESETS[0].colors)
}

/** Fills gaps and drops anything invalid, so old saves and edited files still open. */
export function completeSystem(value: unknown): BrandSystem {
  const raw = obj(value)
  const options = like(DEFAULT_IMPORT, raw.importOptions)
  return {
    source: completeSource(raw.source),
    importOptions: {
      ...options, traceMode: oneOf(options.traceMode, ['ink', 'color'], 'ink'), colors: Math.round(clamp(options.colors, 2, 16, 6)),
      inkBias: clamp(options.inkBias, -100, 100, 0), smoothing: clamp(options.smoothing, 0, 1, 0.3), speckle: clamp(options.speckle, 0, 200, 20),
    },
    palette: completePalette(raw.palette),
    seed: Math.round(clamp(raw.seed, 1, MAX_SEED, 1234)),
    poster: completePoster(raw.poster),
    motion: completeMotion(raw.motion),
  }
}

/** Brings work saved by the eight-mode version forward. */
export function migrateV2(value: unknown): BrandSystem {
  const raw = obj(value)
  const old = obj(raw.poster)
  const renamed: Record<string, ModeId> = { perspective: 'grid', dipole: 'field' }
  const oldMode = typeof old.mode === 'string' ? old.mode : 'hand'
  const hand = obj(obj(old.params).hand)
  const text = obj(obj(old.text)[oldMode])
  const { groundId, accentId } = obj(obj(old.colors)[oldMode])
  const mode = renamed[oldMode] ?? oldMode
  return completeSystem({
    ...raw,
    poster: {
      mode,
      canvas: { aspect: old.aspect, grain: old.grain },
      copy: String(text.headline ?? '').trim() ? { ...text, sub: text.sub ?? '', tags: text.tags || DEFAULT_COPY.tags } : undefined,
      params: { hand },
      colors: { [mode]: { groundId, accentId }, hand: { groundId: hand.transparent ? 'none' : hand.paperId } },
    },
  })
}

const APP = 'procedural-studio'

export const presetText = (system: BrandSystem) =>
  JSON.stringify({ app: APP, kind: 'brand-system', version: 1, ...system }, null, 2)

export function readPreset(text: string): BrandSystem {
  let raw: Raw
  try {
    raw = obj(JSON.parse(text))
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (raw.app !== APP || raw.kind !== 'brand-system') throw new Error('This JSON file is not a Procedural Studio preset.')
  if (typeof raw.version !== 'number' || raw.version > 1) throw new Error('This preset was made by a newer version of Procedural Studio.')
  return completeSystem(raw)
}
