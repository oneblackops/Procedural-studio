import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EFFECTS } from '../components/effects'
import { defaultTracks, type MotionSettings } from '../components/motion/curves'
import { importAsset } from '../lib/importAsset'
import { readRaster } from '../lib/trace'
import type { Asset, AssetSource, ImportOptions } from '../lib/types'
import type {
  BrandSettings, CanvasSettings, ColorSettings, CopySettings, LayoutSettings, ModeId, Params, PosterDoc, Track,
} from '../poster/types'
import {
  AUTO_COLORS, completeSystem, DEFAULT_IMPORT, defaultLayout, migrateV2, readPreset, SAMPLE, type BrandSystem,
} from '../utils/presetIO'
import { useFonts } from './fontStore'

const STORAGE_KEY = 'procedural-studio/v3'
const OLD_KEY = 'procedural-studio/v2'

function loadSaved(): BrandSystem {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) return completeSystem(JSON.parse(saved))
    const old = localStorage.getItem(OLD_KEY)
    if (old) return migrateV2(JSON.parse(old))
  } catch {
    // Damaged or blocked storage: start fresh.
  }
  return completeSystem({})
}

/** Uploads can exceed what the browser will store, so fall back to saving without them. */
function save(state: BrandSystem) {
  for (const attempt of [state, { ...state, source: undefined }]) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(attempt))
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
  const [motion, setMotion] = useState(initial.motion)
  const [asset, setAsset] = useState<Asset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const lastSource = useRef<AssetSource | null>(null)
  // A wordmark has to be redrawn once its font has loaded.
  const { version } = useFonts()
  const fontVersion = source.kind === 'text' ? version : 0

  useEffect(() => {
    let stale = false
    setBusy(true)
    // A new file loads at once; typing or dragging a trace slider waits for a short pause.
    const isNewSource = lastSource.current?.kind !== source.kind || (source.kind !== 'text' && lastSource.current !== source)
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
    }, isNewSource ? 30 : 160)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [source, importOptions, fontVersion])

  const system = useMemo<BrandSystem>(
    () => ({ source, importOptions, palette, seed, poster, motion }), [source, importOptions, palette, seed, poster, motion])

  useEffect(() => {
    const timer = setTimeout(() => save(system), 400)
    return () => clearTimeout(timer)
  }, [system])

  const loadSystem = useCallback((next: BrandSystem) => {
    setSource(next.source)
    setImportOptions(next.importOptions)
    setPalette(next.palette)
    setSeed(next.seed)
    setPoster(next.poster)
    setMotion(next.motion)
  }, [])

  const loadFile = useCallback(async (file: File) => {
    try {
      if (/\.json$/i.test(file.name)) {
        loadSystem(readPreset(await file.text()))
        setError(null)
        return
      }
      let next: AssetSource
      if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
        next = { kind: 'svg', name: file.name, text: await file.text() }
        await importAsset(next, DEFAULT_IMPORT)
      } else if (/^image\/(png|jpeg)$/.test(file.type) || /\.(png|jpe?g)$/i.test(file.name)) {
        const { dataUrl, traceMode } = await readRaster(file)
        next = { kind: 'raster', name: file.name, dataUrl }
        setImportOptions((o) => ({ ...o, traceMode }))
      } else {
        throw new Error(`"${file.name}" is not supported. Use an SVG, PNG or JPG file, or a preset JSON.`)
      }
      setError(null)
      setSource(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be opened.')
    }
  }, [loadSystem])

  const actions = useMemo(() => {
    /** Settings that belong to the open engine only. */
    const own = <K extends 'params' | 'layout' | 'colors'>(group: K, patch: object) =>
      setPoster((p) => ({ ...p, [group]: { ...p[group], [p.mode]: { ...p[group][p.mode], ...patch } } }))
    return {
      patchImport: (patch: Partial<ImportOptions>) => setImportOptions((o) => ({ ...o, ...patch })),
      setMode: (mode: ModeId) => setPoster((p) => ({ ...p, mode })),
      patchCanvas: (patch: Partial<CanvasSettings>) => setPoster((p) => ({ ...p, canvas: { ...p.canvas, ...patch } })),
      patchCopy: (patch: Partial<CopySettings>) => setPoster((p) => ({ ...p, copy: { ...p.copy, ...patch } })),
      patchBrand: (patch: Partial<BrandSettings>) => setPoster((p) => ({ ...p, brand: { ...p.brand, ...patch } })),
      patchParams: (patch: Params) => own('params', patch),
      patchLayout: (patch: Partial<LayoutSettings>) => own('layout', patch),
      patchColors: (patch: Partial<ColorSettings>) => own('colors', patch),
      resetEngine: () => setPoster((p) => ({
        ...p,
        params: { ...p.params, [p.mode]: EFFECTS[p.mode].defaults },
        layout: { ...p.layout, [p.mode]: defaultLayout(p.mode) },
        colors: { ...p.colors, [p.mode]: AUTO_COLORS },
      })),
      patchMotion: (patch: Partial<MotionSettings>) => setMotion((m) => ({ ...m, ...patch })),
      setTracks: (mode: ModeId, change: (tracks: Track[]) => Track[]) =>
        setMotion((m) => ({ ...m, tracks: { ...m.tracks, [mode]: change(m.tracks[mode]) } })),
      resetTracks: (mode: ModeId) => setMotion((m) => ({ ...m, tracks: { ...m.tracks, [mode]: defaultTracks(mode) } })),
      loadSample: () => {
        setError(null)
        setSource(SAMPLE)
      },
    }
  }, [])

  const doc = useMemo<PosterDoc>(() => {
    const { mode, params, copy, layout, brand, colors, canvas } = poster
    return { mode, params: params[mode], text: { ...copy, ...layout[mode] }, brand, colors: colors[mode], canvas, seed, palette }
  }, [poster, seed, palette])

  return useMemo(
    () => ({
      system, source, asset, error, busy, importOptions, palette, seed, poster, motion, doc,
      loadFile, setSource, setPalette, setSeed, ...actions,
    }),
    [system, source, asset, error, busy, importOptions, palette, seed, poster, motion, doc, loadFile, actions],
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
