import { hashSeed, MAX_SEED } from '../../lib/random'
import { EFFECTS } from '../effects'
import type { CurveId, FxSettings, ModeId, Params, PosterDoc, Track } from '../../poster/types'

export interface MotionSettings {
  /** Seconds at normal speed. */
  duration: number
  fps: number
  speed: number
  intensity: number
  loop: boolean
  tracks: Record<ModeId, Track[]>
}

export const FPS = [15, 24, 30, 60]
export const CURVES: Record<CurveId, string> = {
  linear: 'Linear loop', sine: 'Sine wave', ease: 'Ease in-out', spring: 'Spring bounce', step: 'Step / boil',
}

export const loopSeconds = (m: MotionSettings) => m.duration / m.speed
export const frameCount = (m: MotionSettings, fps = m.fps) => Math.max(2, Math.round(loopSeconds(m) * fps))

export interface Target {
  id: string
  label: string
  min: number
  max: number
  /** Whole numbers only. */
  whole?: boolean
  /** min and max look the same, so motion can wrap round. */
  cyclic?: boolean
  /** Always turns full circles at a steady pace, whatever curve is stored. */
  endless?: boolean
}

const COMMON: Target[] = [
  { id: 'brand.scale', label: 'Brand size', min: 0.1, max: 2.5 },
  { id: 'brand.rotate', label: 'Brand rotation', min: -180, max: 180, cyclic: true },
  { id: 'brand.x', label: 'Brand across', min: -0.5, max: 0.5 },
  { id: 'brand.y', label: 'Brand down', min: -0.5, max: 0.5 },
  { id: 'brand.opacity', label: 'Brand opacity', min: 0, max: 1 },
  { id: 'text.size', label: 'Text size', min: 0.4, max: 2.5 },
  { id: 'text.x', label: 'Text across', min: -0.5, max: 0.5 },
  { id: 'text.y', label: 'Text down', min: -0.5, max: 0.5 },
]
/** Post-FX that can move, while they are switched on. */
function fxTargets(fx: FxSettings): Target[] {
  const screened = fx.mode === 'dots' || fx.mode === 'lines'
  return [
    ...(fx.screen ? [
      { id: 'fx.size', label: 'Dot size', min: 2, max: 40 },
      ...(screened ? [{ id: 'fx.angle', label: 'Screen angle', min: 0, max: 180, cyclic: true }] : []),
      { id: 'fx.threshold', label: 'Dither threshold', min: -1, max: 1 },
      { id: 'fx.mix', label: 'Dither mix', min: 0, max: 1 },
    ] : []),
    ...(fx.split ? [
      { id: 'fx.shift', label: 'Colour split distance', min: 0, max: 60 },
      ...(fx.direction === 'linear' ? [{ id: 'fx.splitAngle', label: 'Colour split angle', min: -180, max: 180, cyclic: true }] : []),
      { id: 'fx.falloff', label: 'Colour split falloff', min: 0, max: 1 },
    ] : []),
  ]
}
const SEED: Target = { id: 'seed', label: 'Seed (redraw)', min: 0, max: 1 }

/** Everything that can move in an engine, given which controls are in use. */
export function targetsFor(mode: ModeId, params: Params, fx: FxSettings): { engine: Target[]; common: Target[]; effects: Target[] } {
  const engine = EFFECTS[mode].controls.flatMap((c): Target[] => {
    if (c.type !== 'slider' || (c.when && !c.when(params as never))) return []
    const step = c.step ?? 1
    return [{
      id: `p:${c.key}`, label: c.label, min: c.min, max: c.max, whole: step >= 1 && c.unit !== '°',
      cyclic: c.cyclic || (c.unit === '°' && c.max - c.min >= 360), endless: c.endless,
    }]
  })
  return { engine: [...engine, SEED], common: COMMON, effects: fxTargets(fx) }
}

const findTarget = (doc: PosterDoc, id: string) => {
  const { engine, common, effects } = targetsFor(doc.mode, doc.params, doc.fx)
  return [...engine, ...common, ...effects].find((x) => x.id === id)
}

const TAU = Math.PI * 2
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
/** Overshoots, settles, and lands exactly on 1. */
const spring = (t: number) => (t >= 1 ? 1 : 1 - Math.exp(-5.5 * t) * Math.cos(t * 14) * (1 - t))
/** There and back again. */
const pingPong = (t: number, shape: (t: number) => number) => (t < 0.5 ? shape(t * 2) : 1 - shape(t * 2 - 1))

function valueAt(base: number, target: Target, track: Track, t: number, intensity: number): number {
  const rate = Math.max(1, Math.round(track.rate))
  const range = target.max - target.min
  const u = (t * rate) % 1
  const sway = track.curve === 'sine' ? Math.sin(TAU * t * rate) : 0
  // Step holds a random value per step; the first is always the resting one.
  const index = Math.floor(t * rate + 1e-6) % rate
  const jump = index ? (hashSeed(index, 977) / 0x7fffffff) * 2 - 1 : 0

  if (target.cyclic) {
    const curve = target.endless ? 'linear' : track.curve
    let turn: number
    if (curve === 'sine') turn = (track.amount * intensity * sway) / 2
    else {
      const sign = track.amount < 0 ? -1 : 1
      const shape = curve === 'ease' ? smooth : curve === 'spring' ? spring : (x: number) => x
      // Whole turns only, or the loop would not close.
      turn = sign * (curve === 'step' ? index / rate : Math.floor(t * rate) + shape(u))
    }
    const v = (base - target.min) / range + turn
    return target.min + (v - Math.floor(v)) * range
  }

  const travel = track.amount * intensity * range
  // The path is slid inside the slider's range, so it never flattens against an end.
  const inside = (v: number, lo: number, hi: number) => Math.min(Math.max(v, target.min + lo), target.max - hi)
  const size = Math.min(range, Math.abs(travel))
  let v: number
  if (track.curve === 'sine' || track.curve === 'step') {
    v = inside(base, size / 2, size / 2) + (Math.sign(travel) * size * (track.curve === 'sine' ? sway : jump)) / 2
  } else {
    const shape = track.curve === 'ease' ? smooth : track.curve === 'spring' ? spring : (x: number) => x
    v = (travel >= 0 ? inside(base, 0, size) : inside(base, size, 0)) + Math.sign(travel) * size * pingPong(u, shape)
  }
  v = Math.min(target.max, Math.max(target.min, v))
  return target.whole ? Math.round(v) : v
}

/** The same poster at time t of the loop, 0 to 1. Rendering stays unaware of motion. */
export function applyMotion(doc: PosterDoc, motion: MotionSettings, t: number): PosterDoc {
  if (motion.intensity === 0) return doc
  const out = { ...doc, params: { ...doc.params }, brand: { ...doc.brand }, text: { ...doc.text }, fx: { ...doc.fx } }
  if (motion.tracks[doc.mode].some((x) => x.target === 'text.y')) out.text.float = true
  for (const track of motion.tracks[doc.mode]) {
    if (track.target === 'seed') {
      const steps = Math.max(1, Math.round(track.rate))
      const index = Math.floor((t % 1) * steps + 1e-6)
      if (index) out.seed = (hashSeed(doc.seed, 5000 + index) % MAX_SEED) + 1
      continue
    }
    const target = findTarget(doc, track.target)
    if (!target) continue
    const [group, key] = track.target.startsWith('p:') ? ['params', track.target.slice(2)] : track.target.split('.')
    const bag = out[group as 'params'] as Params
    if (typeof bag[key] === 'number') bag[key] = valueAt(bag[key], target, track, t % 1, motion.intensity)
  }
  return out
}

let nextId = 0
export const newTrack = (track: Omit<Track, 'id'>): Track => ({ ...track, id: `t${Date.now().toString(36)}${nextId++}` })
export const defaultTracks = (mode: ModeId): Track[] => EFFECTS[mode].motion.map(newTrack)
