import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import sampleSvg from '../assets/sample.svg?raw'
import { defaultBrand, defaultText, EFFECTS, MODE_IDS } from '../components/effects'
import { importAsset } from '../lib/importAsset'
import { toSwatches, PRESETS } from '../lib/palettes'
import { readRaster } from '../lib/trace'
import type { Asset, AssetSource, ImportOptions, Swatch } from '../lib/types'
import {
  ASPECTS, type AspectId, type BrandSettings, type ColorSettings, type ModeId, type MotionHandoff, type Params,
  type PosterDoc, type TextSettings,
} from '../poster/types'

const STORAGE_KEY = 'procedural-studio/v2'
const OLD_STORAGE_KEY = 'procedural-studio/v1'

export const SAMPLE: AssetSource = { kind: 'svg', name: 'Sample plant', text: sampleSvg, sample: true }

export const DEFAULT_IMPORT: ImportOptions = {
  removeBackground: true,
  traceMode: 'ink',
  inkBias: 0,
  invert: false,
  fillEnclosed: true,
  colors: 6,
  smoothing: 0.3,
  speckle: 20,
}

/** Settings for all eight modes, so switching back and forth loses nothing. */
export interface PosterState {
  mode: ModeId
  aspect: AspectId
  grain: number
  params: Params
  text: Record<ModeId, TextSettings>
  brand: Record<ModeId, BrandSettings>
  colors: Record<ModeId, ColorSettings>
}

const forEachMode = <T,>(make: (mode: ModeId) => T) =>
  Object.fromEntries(MODE_IDS.map((mode) => [mode, make(mode)])) as Record<ModeId, T>

const AUTO_COLORS: ColorSettings = { groundId: 'auto', accentId: 'auto' }

/** Fills anything missing from saved settings, so older saves keep working. */
function completePoster(saved: Partial<PosterState> = {}): PosterState {
  return {
    mode: saved.mode && saved.mode in EFFECTS ? saved.mode : 'hand',
    aspect: saved.aspect && saved.aspect in ASPECTS ? saved.aspect : 'poster',
    grain: saved.grain ?? 0.15,
    params: forEachMode((m) => ({ ...EFFECTS[m].defaults, ...saved.params?.[m] })) as unknown as Params,
    text: forEachMode((m) => ({ ...defaultText(m), ...saved.text?.[m] })),
    brand: forEachMode((m) => ({ ...defaultBrand(m), ...saved.brand?.[m] })),
    colors: forEachMode((m) => ({ ...AUTO_COLORS, ...saved.colors?.[m] })),
  }
}

interface Saved {
  source: AssetSource
  importOptions: ImportOptions
  palette: Swatch[]
  seed: number
  poster: PosterState
  handoff: MotionHandoff | null
}

function loadSaved(): Saved {
  const fallback: Saved = {
    source: SAMPLE,
    importOptions: DEFAULT_IMPORT,
    palette: toSwatches(PRESETS[0].colors),
    seed: 1234,
    poster: completePoster(),
    handoff: null,
  }
  try {
    const old = localStorage.getItem(OLD_STORAGE_KEY)
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? old ?? '{}') as Partial<Saved> & { vector?: Params['hand'] }
    if (saved.vector && !saved.poster) saved.poster = { params: { hand: saved.vector } } as PosterState
    return {
      source: saved.source && !(saved.source.kind === 'svg' && saved.source.sample) ? saved.source : SAMPLE,
      importOptions: { ...DEFAULT_IMPORT, ...saved.importOptions },
      palette: saved.palette?.length ? saved.palette : fallback.palette,
      seed: saved.seed ?? fallback.seed,
      poster: completePoster(saved.poster),
      handoff: saved.handoff ?? null,
    }
  } catch {
    return fallback
  }
}

/** Uploads can exceed what the browser will store, so fall back to saving less. */
function save(state: Saved) {
  for (const attempt of [state, { ...state, handoff: null }, { ...state, handoff: null, source: undefined }]) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(attempt))
      localStorage.removeItem(OLD_STORAGE_KEY)
      return
    } catch {
      // Full or blocked; try the smaller version.
    }
  }
}

function useStudioState() {
  const [initial] = useState(loadSaved)
  const [source, setSource] = useState(initial.source)
  const [importOptions, setImportOptions] = useState(initial.importOptions)
  const [palette, setPalette] = useState(initial.palette)
  const [seed, setSeed] = useState(initial.seed)
  const [poster, setPoster] = useState(initial.poster)
  const [handoff, setHandoff] = useState(initial.handoff)
  const [asset, setAsset] = useState<Asset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const lastSource = useRef<AssetSource | null>(null)

  useEffect(() => {
    let stale = false
    setBusy(true)
    // A new file loads at once; dragging a trace slider waits for a short pause.
    const isNewSource = lastSource.current !== source
    const timer = setTimeout(async () => {
      try {
        const next = await importAsset(source, importOptions)
        if (stale) return
        lastSource.current = source
        setAsset(next)
        setError(null)
      } catch (e) {
        if (stale) return
        // Keep the last good artwork on the canvas.
        setError(e instanceof Error ? e.message : 'This file could not be imported.')
      }
      setBusy(false)
    }, isNewSource ? 30 : 120)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [source, importOptions])

  useEffect(() => {
    const timer = setTimeout(() => save({ source, importOptions, palette, seed, poster, handoff }), 400)
    return () => clearTimeout(timer)
  }, [source, importOptions, palette, seed, poster, handoff])

  const loadFile = useCallback(async (file: File) => {
    try {
      let next: AssetSource
      if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
        next = { kind: 'svg', name: file.name, text: await file.text() }
        await importAsset(next, DEFAULT_IMPORT)
      } else if (/^image\/(png|jpeg)$/.test(file.type) || /\.(png|jpe?g)$/i.test(file.name)) {
        const { dataUrl, traceMode } = await readRaster(file)
        next = { kind: 'raster', name: file.name, dataUrl }
        setImportOptions((o) => ({ ...o, traceMode }))
      } else {
        throw new Error(`"${file.name}" is not supported. Use an SVG, PNG or JPG file.`)
      }
      setError(null)
      setSource(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be opened.')
    }
  }, [])

  const patchImport = useCallback(
    (patch: Partial<ImportOptions>) => setImportOptions((o) => ({ ...o, ...patch })), [])
  const setMode = useCallback((mode: ModeId) => setPoster((p) => ({ ...p, mode })), [])
  const setAspect = useCallback((aspect: AspectId) => setPoster((p) => ({ ...p, aspect })), [])
  const setGrain = useCallback((grain: number) => setPoster((p) => ({ ...p, grain })), [])
  // These act on the open mode; every mode keeps its own settings.
  const patchParams = useCallback(
    (patch: object) => setPoster((p) => ({ ...p, params: { ...p.params, [p.mode]: { ...p.params[p.mode], ...patch } } })), [])
  const patchText = useCallback(
    (patch: Partial<TextSettings>) => setPoster((p) => ({ ...p, text: { ...p.text, [p.mode]: { ...p.text[p.mode], ...patch } } })), [])
  const patchBrand = useCallback(
    (patch: Partial<BrandSettings>) => setPoster((p) => ({ ...p, brand: { ...p.brand, [p.mode]: { ...p.brand[p.mode], ...patch } } })), [])
  const patchColors = useCallback(
    (patch: Partial<ColorSettings>) => setPoster((p) => ({ ...p, colors: { ...p.colors, [p.mode]: { ...p.colors[p.mode], ...patch } } })), [])

  const doc = useMemo(
    () => ({
      mode: poster.mode, params: poster.params[poster.mode], text: poster.text[poster.mode], brand: poster.brand[poster.mode],
      colors: poster.colors[poster.mode], aspect: poster.aspect, grain: poster.grain, seed, palette,
    }) as PosterDoc,
    [poster, seed, palette],
  )
  const sendToMotion = useCallback(
    () => setHandoff({ doc, source, importOptions, sentAt: Date.now() }), [doc, source, importOptions])
  const loadSample = useCallback(() => {
    setError(null)
    setSource(SAMPLE)
  }, [])

  return useMemo(
    () => ({
      source, asset, error, busy, importOptions, palette, seed, poster, doc, handoff,
      loadFile, loadSample, patchImport, setPalette, setSeed,
      setMode, setAspect, setGrain, patchParams, patchText, patchBrand, patchColors, sendToMotion,
    }),
    [
      source, asset, error, busy, importOptions, palette, seed, poster, doc, handoff, loadFile, loadSample, patchImport,
      setMode, setAspect, setGrain, patchParams, patchText, patchBrand, patchColors, sendToMotion,
    ],
  )
}

const StudioContext = createContext<ReturnType<typeof useStudioState> | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  return <StudioContext value={useStudioState()}>{children}</StudioContext>
}

export function useStudio() {
  const value = useContext(StudioContext)
  if (!value) throw new Error('useStudio must be used inside StudioProvider')
  return value
}
