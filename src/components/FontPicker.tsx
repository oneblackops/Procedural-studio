import { ChevronDown, Monitor, Upload, X } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { customFont, familyOf, FONTS, isBuiltIn } from '../poster/text'
import type { CopySettings, FontId } from '../poster/types'
import {
  addFontFiles, canListInstalled, cssName, isFontAvailable, removeUploadedFamily, scanInstalledFonts, uploadedFamilies, useFonts,
  type FontFamily,
} from '../state/fontStore'
import { Button, Toggle } from './controls'

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin', 200: 'Extra light', 300: 'Light', 350: 'Semilight', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold',
  800: 'Extra bold', 900: 'Black',
}

type FontChoice = Pick<CopySettings, 'font' | 'weight' | 'italic'>

export function FontPicker({ text, onChange }: { text: FontChoice; onChange: (patch: Partial<FontChoice>) => void }) {
  const fonts = useFonts()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [typed, setTyped] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const panelId = useId()
  const uploaded = useMemo(() => uploadedFamilies(fonts.uploaded), [fonts.uploaded])

  const builtIn = isBuiltIn(text.font)
  const name = familyOf(text.font)
  const current: FontFamily | undefined = builtIn
    ? undefined
    : (uploaded.find((f) => f.family === name) ?? fonts.installed.find((f) => f.family === name))
  const weights = current?.weights ?? [400, 600, 700]
  const missing = !builtIn && !uploaded.some((f) => f.family === name) && !isFontAvailable(name)
  const matches = (family: string) => family.toLowerCase().includes(search.trim().toLowerCase())
  const pick = (font: string) => onChange({ font, weight: 0, italic: false })

  const row = (id: string, label: string, css: string, onRemove?: () => void) => (
    // Off-screen rows are skipped, so hundreds of typefaces do not load at once.
    <li key={id} className="flex items-center [contain-intrinsic-size:auto_34px] [content-visibility:auto]">
      <button
        type="button" aria-pressed={text.font === id} onClick={() => pick(id)} title={label}
        className={`h-[34px] min-w-0 flex-1 truncate rounded px-2 text-left text-[15px] ${text.font === id ? 'bg-text text-panel' : 'hover:bg-hover'}`}
        style={{ fontFamily: css }}
      >
        {label}
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="grid size-7 shrink-0 place-items-center rounded text-soft hover:bg-hover hover:text-text">
          <X size={14} aria-hidden />
        </button>
      )}
    </li>
  )
  const group = (title: string, rows: React.ReactNode[]) =>
    rows.length > 0 && (
      <div>
        <h3 className="px-2 pt-2 pb-1 text-xs text-soft">{title}</h3>
        <ul>{rows}</ul>
      </div>
    )

  const builtInRows = (Object.keys(FONTS) as FontId[]).filter((id) => matches(FONTS[id].label)).map((id) => row(id, FONTS[id].label, FONTS[id].family))
  const uploadedRows = uploaded.filter((f) => matches(f.family)).map((f) =>
    row(customFont(f.family), f.family, `"${cssName(f.family)}"`, () => {
      void removeUploadedFamily(f.family)
      if (name === f.family) pick('sans')
    }))
  const installedRows = fonts.installed.filter((f) => matches(f.family)).map((f) => row(customFont(f.family), f.family, `"${cssName(f.family)}", sans-serif`))

  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <div className="mb-1.5 text-soft">Font</div>
        <button
          type="button" aria-label={`Font: ${builtIn ? FONTS[text.font as FontId].label : name}`} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}
          className="flex h-9 w-full items-center justify-between gap-2 rounded-md bg-raised px-2.5 text-[15px] hover:bg-hover"
        >
          <span className="truncate" style={{ fontFamily: builtIn ? FONTS[text.font as FontId].family : `"${cssName(name)}", sans-serif` }}>
            {builtIn ? FONTS[text.font as FontId].label : name}
          </span>
          <ChevronDown size={16} aria-hidden className={`shrink-0 text-soft transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {missing && <p className="text-xs leading-relaxed text-alert">{name} is not available on this computer, so a standard font is shown instead.</p>}

      {open && (
        <div id={panelId} className="flex flex-col gap-2 rounded-lg border border-edge p-2">
          <input
            type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search fonts" aria-label="Search fonts"
            className="h-8 rounded-md bg-raised px-2.5 placeholder:text-soft"
          />
          <div className="max-h-72 overflow-y-auto">
            {group('Standard', builtInRows)}
            {group('Your font files', uploadedRows)}
            {group(`Installed on this PC (${installedRows.length})`, installedRows)}
            {!builtInRows.length && !uploadedRows.length && !installedRows.length && (
              <p className="p-2 text-xs text-soft">No fonts match “{search}”.</p>
            )}
          </div>
          {canListInstalled ? (
            <Button disabled={fonts.scanning} onClick={() => void scanInstalledFonts()}>
              <Monitor size={16} aria-hidden />
              {fonts.scanning ? 'Finding fonts…' : fonts.installed.length ? 'Refresh installed fonts' : 'Show installed fonts'}
            </Button>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (typed.trim()) pick(customFont(typed.trim()))
              }}
            >
              <input
                value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Installed font name" aria-label="Installed font name"
                className="h-8 min-w-0 flex-1 rounded-md bg-raised px-2.5 placeholder:text-soft"
              />
              <Button type="submit">Use</Button>
            </form>
          )}
          {!canListInstalled && <p className="text-xs leading-relaxed text-soft">This browser cannot list fonts. Type a name, or use Chrome or Edge to browse them.</p>}
          <Button onClick={() => input.current?.click()}>
            <Upload size={16} aria-hidden /> Add font files
          </Button>
          <input
            ref={input} type="file" hidden multiple accept=".ttf,.otf,.woff,.woff2" aria-label="Font files"
            onChange={async (e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              const family = await addFontFiles(files)
              if (family) pick(customFont(family))
            }}
          />
          {fonts.error && <p role="alert" className="text-xs leading-relaxed text-alert">{fonts.error}</p>}
        </div>
      )}

      <label className="flex items-center justify-between text-soft">
        Weight
        <select
          value={weights.includes(text.weight) ? text.weight : 0} onChange={(e) => onChange({ weight: Number(e.target.value) })}
          className="h-8 rounded-md bg-raised px-2 text-text"
        >
          <option value={0}>Auto</option>
          {weights.map((w) => <option key={w} value={w}>{WEIGHT_NAMES[w] ?? w}</option>)}
        </select>
      </label>
      <Toggle label="Italic" checked={text.italic} onChange={(italic) => onChange({ italic })} />
    </div>
  )
}
