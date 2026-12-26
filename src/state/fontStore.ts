import { useSyncExternalStore } from 'react'
import { isItalic, readFontInfo, styleWeight, type FontInfo } from '../lib/fontFile'

export interface FontFamily {
  family: string
  weights: number[]
  italic: boolean
}

export interface StoredFont extends FontInfo {
  id: string
  filename: string
  data: ArrayBuffer
}

export interface FontState {
  /** Changes whenever text may need redrawing. */
  version: number
  uploaded: StoredFont[]
  installed: FontFamily[]
  scanning: boolean
  error: string | null
}

interface LocalFontData { family: string; style: string }
type FontWindow = Window & { queryLocalFonts?: () => Promise<LocalFontData[]> }

const LIST_KEY = 'procedural-studio/installed-fonts'
export const canListInstalled = 'queryLocalFonts' in window

function savedList(): FontFamily[] {
  try {
    return JSON.parse(localStorage.getItem(LIST_KEY) ?? '[]') as FontFamily[]
  } catch {
    return []
  }
}

let state: FontState = { version: 0, uploaded: [], installed: savedList(), scanning: false, error: null }
const listeners = new Set<() => void>()
const faces = new Map<string, FontFace>()

function update(patch: Partial<FontState>) {
  state = { ...state, ...patch, version: state.version + 1 }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useFonts = () => useSyncExternalStore(subscribe, () => state)

/** Uploaded files live in IndexedDB, which has room for them and works from file://. */
function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('procedural-studio', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('fonts', { keyPath: 'id' })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('fonts', mode)
      const request = action(tx.objectStore('fonts'))
      tx.oncomplete = () => {
        db.close()
        resolve(request.result)
      }
      tx.onerror = tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}

const weightRange = (f: FontInfo) => (f.maxWeight && f.maxWeight > f.weight ? `${f.weight} ${f.maxWeight}` : String(f.weight))

async function register(font: StoredFont) {
  const face = new FontFace(cssName(font.family), font.data, { weight: weightRange(font), style: font.italic ? 'italic' : 'normal' })
  await face.load()
  const old = faces.get(font.id)
  if (old) document.fonts.delete(old)
  document.fonts.add(face)
  faces.set(font.id, face)
}

/** Font names go into CSS, so characters that could end the string are dropped. */
export const cssName = (family: string) => family.replace(/["'\\<>;{}\n]/g, '')

/** Loads font files and returns the family of the first one that worked. */
export async function addFontFiles(files: File[]): Promise<string | null> {
  const added: StoredFont[] = []
  const failed: string[] = []
  let unsaved = false
  for (const file of files) {
    try {
      const data = await file.arrayBuffer()
      const info = readFontInfo(data, file.name)
      const font = { ...info, id: `${info.family}|${weightRange(info)}|${info.italic}`, filename: file.name, data }
      await register(font)
      added.push(font)
      await withStore('readwrite', (store) => store.put(font)).catch(() => (unsaved = true))
    } catch {
      failed.push(file.name)
    }
  }
  const ids = new Set(added.map((f) => f.id))
  update({
    uploaded: [...state.uploaded.filter((f) => !ids.has(f.id)), ...added],
    error: failed.length
      ? `Could not read ${failed.join(', ')}. Use TTF, OTF, WOFF or WOFF2 files, unzipped.`
      : unsaved ? 'The font works now, but the browser would not save it for next time.' : null,
  })
  return added[0]?.family ?? null
}

export async function removeUploadedFamily(family: string) {
  const gone = state.uploaded.filter((f) => f.family === family)
  for (const font of gone) {
    const face = faces.get(font.id)
    if (face) document.fonts.delete(face)
    faces.delete(font.id)
    await withStore('readwrite', (store) => store.delete(font.id)).catch(() => {})
  }
  update({ uploaded: state.uploaded.filter((f) => f.family !== family) })
}

/** Must be called from a click: the browser asks for permission the first time. */
export async function scanInstalledFonts() {
  const query = (window as FontWindow).queryLocalFonts
  if (!query) return
  update({ scanning: true, error: null })
  try {
    const found = await query.call(window)
    if (!found.length) throw new Error('blocked')
    const families = new Map<string, FontFamily>()
    for (const { family, style } of found) {
      const entry = families.get(family) ?? { family, weights: [], italic: false }
      const weight = styleWeight(style)
      if (!entry.weights.includes(weight)) entry.weights.push(weight)
      if (isItalic(style)) entry.italic = true
      families.set(family, entry)
    }
    const installed = [...families.values()].sort((a, b) => a.family.localeCompare(b.family))
    installed.forEach((f) => f.weights.sort((a, b) => a - b))
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(installed))
    } catch {
      // The list can be scanned again next time.
    }
    update({ installed, scanning: false })
  } catch {
    update({
      scanning: false,
      error: 'The browser blocked the font list. Click the icon left of the address bar, allow Fonts, then try again.',
    })
  }
}

/** Uploaded files grouped by family, in the same shape as installed fonts. */
export function uploadedFamilies(uploaded: StoredFont[]): FontFamily[] {
  const families = new Map<string, FontFamily>()
  for (const font of uploaded) {
    const entry = families.get(font.family) ?? { family: font.family, weights: [], italic: false }
    const top = font.maxWeight ?? font.weight
    const weights = top > font.weight
      ? [100, 200, 300, 400, 500, 600, 700, 800, 900].filter((w) => w >= font.weight && w <= top)
      : [font.weight]
    entry.weights = [...new Set([...entry.weights, ...weights])].sort((a, b) => a - b)
    entry.italic ||= font.italic
    families.set(font.family, entry)
  }
  return [...families.values()].sort((a, b) => a.family.localeCompare(b.family))
}

let probe: CanvasRenderingContext2D | null = null

/** Browsers never report a missing font, but its text measures the same as the fallback. */
export function isFontAvailable(family: string): boolean {
  probe ??= document.createElement('canvas').getContext('2d')!
  const width = (font: string) => {
    probe!.font = `80px ${font}`
    return probe!.measureText('mmMwWLli10&@QgR').width
  }
  return ['monospace', 'serif', 'sans-serif'].some((generic) => width(`"${cssName(family)}", ${generic}`) !== width(generic))
}

/** @font-face rules for uploaded fonts that appear in some SVG markup. */
export function embeddedFontCss(markup: string): string {
  return state.uploaded
    .filter((f) => markup.includes(`'${cssName(f.family)}'`))
    .map((f) => {
      const bytes = new Uint8Array(f.data)
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return `@font-face{font-family:'${cssName(f.family)}';font-weight:${weightRange(f)};font-style:${f.italic ? 'italic' : 'normal'};src:url(data:font/${f.filename.split('.').pop()!.toLowerCase()};base64,${btoa(binary)})}`
    })
    .join('')
}

async function restore() {
  const saved = await withStore('readonly', (store) => store.getAll() as IDBRequest<StoredFont[]>).catch(() => [])
  const ready: StoredFont[] = []
  for (const font of saved) {
    try {
      await register(font)
      ready.push(font)
    } catch {
      // A damaged entry is skipped rather than blocking the rest.
    }
  }
  const loaded = new Set(state.uploaded.map((f) => f.id))
  if (ready.length) update({ uploaded: [...ready.filter((f) => !loaded.has(f.id)), ...state.uploaded] })
}
void restore()
