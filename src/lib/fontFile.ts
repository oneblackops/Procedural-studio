export interface FontInfo {
  family: string
  weight: number
  /** Set for variable fonts. */
  maxWeight?: number
  italic: boolean
}

const WEIGHTS: [RegExp, number][] = [
  [/(extra|ultra)[\s-]?light/i, 200],
  [/semi[\s-]?light|demi[\s-]?light/i, 350],
  [/(semi|demi)[\s-]?bold/i, 600],
  [/(extra|ultra)[\s-]?bold/i, 800],
  [/thin|hairline/i, 100],
  [/light/i, 300],
  [/medium/i, 500],
  [/bold/i, 700],
  [/black|heavy/i, 900],
]

export const styleWeight = (style: string) => WEIGHTS.find(([pattern]) => pattern.test(style))?.[1] ?? 400
export const isItalic = (style: string) => /italic|oblique/i.test(style)

export const isFontFile = (file: File) => /\.(ttf|otf|woff2?)$/i.test(file.name)

/** "OpenSans-BoldItalic.woff2" gives Open Sans, 700, italic. */
function fromFilename(filename: string): FontInfo {
  const base = filename.replace(/\.[^.]+$/, '')
  const [name, ...rest] = base.split(/[-_]/)
  const styled = rest.some((part) => /regular|variable|italic|oblique|roman/i.test(part) || styleWeight(part) !== 400)
  const family = (styled ? name : base.replace(/[-_]+/g, ' ')).replace(/([a-z])([A-Z])/g, '$1 $2').trim()
  const style = styled ? rest.join(' ') : ''
  return { family: family || 'Uploaded font', weight: styleWeight(style), italic: isItalic(style) }
}

/** Reads the real family name and weight from a TTF or OTF. WOFF is compressed, so its filename is used. */
export function readFontInfo(data: ArrayBuffer, filename: string): FontInfo {
  const guess = fromFilename(filename)
  try {
    const view = new DataView(data)
    const signature = view.getUint32(0)
    if (signature !== 0x00010000 && signature !== 0x4f54544f && signature !== 0x74727565) return guess
    const tables = new Map<string, number>()
    for (let i = 0; i < view.getUint16(4); i++) {
      const at = 12 + i * 16
      tables.set(String.fromCharCode(...new Uint8Array(data, at, 4)), view.getUint32(at + 8))
    }

    const names = new Map<number, string>()
    const nameTable = tables.get('name')
    if (nameTable !== undefined) {
      const strings = nameTable + view.getUint16(nameTable + 4)
      for (let i = 0; i < view.getUint16(nameTable + 2); i++) {
        const at = nameTable + 6 + i * 12
        const [platform, , language, id, length, offset] = Array.from({ length: 6 }, (_, k) => view.getUint16(at + k * 2))
        if (id !== 1 && id !== 16) continue
        const bytes = new Uint8Array(data, strings + offset, length)
        const text = new TextDecoder(platform === 1 ? 'macintosh' : 'utf-16be').decode(bytes).trim()
        // Prefer the Windows English entry over translations.
        if (text && (!names.has(id) || (platform === 3 && language === 0x409))) names.set(id, text)
      }
    }

    const info: FontInfo = { ...guess, family: names.get(16) ?? names.get(1) ?? guess.family }
    const os2 = tables.get('OS/2')
    if (os2 !== undefined) {
      info.weight = Math.min(1000, Math.max(1, view.getUint16(os2 + 4)))
      info.italic = (view.getUint16(os2 + 62) & 1) === 1
    }
    const fvar = tables.get('fvar')
    if (fvar !== undefined) {
      const axes = fvar + view.getUint16(fvar + 4)
      for (let i = 0; i < view.getUint16(fvar + 8); i++) {
        const at = axes + i * view.getUint16(fvar + 10)
        if (String.fromCharCode(...new Uint8Array(data, at, 4)) !== 'wght') continue
        info.weight = Math.round(view.getInt32(at + 4) / 65536)
        info.maxWeight = Math.round(view.getInt32(at + 12) / 65536)
      }
    }
    return info
  } catch {
    return guess
  }
}
