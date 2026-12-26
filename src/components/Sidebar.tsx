import { Dices, Plus, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseHex } from '../lib/color'
import { PRESETS, toSwatches } from '../lib/palettes'
import { isFontFile } from '../lib/fontFile'
import { MAX_SEED, randomSeed } from '../lib/random'
import type { Swatch } from '../lib/types'
import { customFont } from '../poster/text'
import { addFontFiles } from '../state/fontStore'
import { DEFAULT_IMPORT, useStudio } from '../state/StudioContext'
import { Button, Choice, NumberField, Section, Slider, Toggle } from './controls'

function AssetPanel() {
  const { source, asset, error, busy, importOptions: o, patchImport, loadFile, loadSample, patchText } = useStudio()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const isSample = source.kind === 'svg' && source.sample

  // The whole window accepts drops; a near miss must not navigate away from the app.
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (hasFiles(e) && --depth <= 0) setDragging(false)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const files = [...(e.dataTransfer?.files ?? [])]
      const fontFiles = files.filter(isFontFile)
      if (fontFiles.length) {
        void addFontFiles(fontFiles).then((family) => family && patchText({ show: true, font: customFont(family), weight: 0, italic: false }))
        return
      }
      if (files[0]) void loadFile(files[0])
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [loadFile, patchText])

  return (
    <Section title="Brand artwork">
      <button
        type="button" onClick={() => input.current?.click()}
        className={`flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-3 py-5 text-center transition-colors ${
          dragging ? 'border-text bg-hover' : 'border-edge hover:bg-raised'
        }`}
      >
        <Upload size={18} aria-hidden />
        <span className="font-medium">{dragging ? 'Drop to import' : 'Drop a file or browse'}</span>
        <span className="text-xs text-soft">SVG, or a PNG / JPG sketch</span>
      </button>
      <input
        ref={input} type="file" hidden accept=".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void loadFile(file)
          e.target.value = ''
        }}
      />
      <div className="flex items-center gap-3">
        {source.kind === 'raster' && (
          <img src={source.dataUrl} alt="Original sketch" className="size-11 shrink-0 rounded bg-white object-contain" />
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium" title={source.name}>{source.name}</div>
          <div className="text-xs text-soft" aria-live="polite">
            {busy ? 'Converting…' : asset && `${asset.shapes.length} ${asset.shapes.length === 1 ? 'shape' : 'shapes'}`}
          </div>
        </div>
        {!isSample && <Button onClick={loadSample}>Use sample</Button>}
      </div>
      {error && <p role="alert" className="text-xs leading-relaxed text-alert">{error}</p>}
      {asset?.notes.map((note) => <p key={note} className="text-xs leading-relaxed text-soft">{note}</p>)}

      {source.kind === 'raster' && (
        <>
          <Choice
            label="Trace mode" value={o.traceMode} onChange={(traceMode) => patchImport({ traceMode })}
            options={[{ value: 'ink', label: 'Line sketch' }, { value: 'color', label: 'Colour image' }]}
          />
          {o.traceMode === 'ink' ? (
            <>
              <Slider label="Ink sensitivity" value={o.inkBias} min={-100} max={100}
                defaultValue={DEFAULT_IMPORT.inkBias} onChange={(inkBias) => patchImport({ inkBias })} />
              <Toggle label="Colour in enclosed areas" checked={o.fillEnclosed} onChange={(fillEnclosed) => patchImport({ fillEnclosed })} />
              <Toggle label="Light lines on dark" checked={o.invert} onChange={(invert) => patchImport({ invert })} />
            </>
          ) : (
            <Slider label="Colours" value={o.colors} min={2} max={16}
              defaultValue={DEFAULT_IMPORT.colors} onChange={(v) => patchImport({ colors: Math.round(v) })} />
          )}
          <Slider label="Smoothing" value={o.smoothing} min={0} max={1} step={0.05}
            defaultValue={DEFAULT_IMPORT.smoothing} onChange={(smoothing) => patchImport({ smoothing })} />
          <Slider label="Ignore specks" value={o.speckle} min={0} max={200}
            defaultValue={DEFAULT_IMPORT.speckle} onChange={(speckle) => patchImport({ speckle })} />
        </>
      )}
      {!isSample && (source.kind === 'svg' || o.traceMode === 'color') && (
        <Toggle label="Remove background" checked={o.removeBackground} onChange={(removeBackground) => patchImport({ removeBackground })} />
      )}
    </Section>
  )
}

function SwatchRow({ swatch, index, canRemove, onColor, onRemove }: {
  swatch: Swatch; index: number; canRemove: boolean; onColor: (color: string) => void; onRemove: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = draft !== null && !parseHex(draft)
  const commit = () => {
    const color = draft === null ? null : parseHex(draft)
    if (color) onColor(color)
    setDraft(null)
  }
  return (
    <li className="flex items-center gap-2">
      <input
        type="color" value={swatch.color} aria-label={`Colour ${index + 1}`}
        onChange={(e) => onColor(e.target.value)} className="color-well h-7 w-9 rounded-md ring-1 ring-edge"
      />
      <input
        type="text" value={draft ?? swatch.color} aria-label={`Colour ${index + 1} hex code`} aria-invalid={invalid}
        spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setDraft(null)
        }}
        className={`h-7 min-w-0 flex-1 rounded-md bg-raised px-2 font-mono text-xs ${invalid ? 'text-alert' : ''}`}
      />
      <button
        type="button" disabled={!canRemove} onClick={onRemove} aria-label={`Remove colour ${index + 1}`}
        className="grid size-7 place-items-center rounded-md text-soft hover:bg-raised hover:text-text disabled:opacity-30"
      >
        <X size={14} aria-hidden />
      </button>
    </li>
  )
}

function PalettePanel() {
  const { palette, setPalette } = useStudio()
  const current = palette.map((c) => c.color).join()
  const add = () =>
    setPalette((p) => {
      const next = Math.max(...p.map((c) => Number(c.id.slice(1)) || 0)) + 1
      const [r, g, b] = [0, 0, 0].map(() => 60 + Math.floor(Math.random() * 180))
      return [...p, { id: `s${next}`, color: '#' + [r, g, b].map((v) => v.toString(16)).join('') }]
    })
  return (
    <Section
      title="Colour palette"
      action={
        <button type="button" onClick={add} disabled={palette.length >= 12}
          className="flex h-6 items-center gap-1 rounded px-1.5 text-xs text-soft hover:bg-raised hover:text-text disabled:opacity-40">
          <Plus size={14} aria-hidden /> Add colour
        </button>
      }
    >
      <ul className="flex flex-col gap-1.5">
        {palette.map((swatch, i) => (
          <SwatchRow
            key={swatch.id} swatch={swatch} index={i} canRemove={palette.length > 1}
            onColor={(color) => setPalette((p) => p.map((c) => (c.id === swatch.id ? { ...c, color } : c)))}
            onRemove={() => setPalette((p) => p.filter((c) => c.id !== swatch.id))}
          />
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-x-2 gap-y-2.5" role="group" aria-label="Preset palettes">
        {PRESETS.map((preset) => (
          <button
            key={preset.name} type="button" aria-pressed={preset.colors.join() === current}
            onClick={() => setPalette(toSwatches(preset.colors))}
            className="group rounded-md p-1 text-left hover:bg-raised aria-pressed:bg-raised"
          >
            <span className="flex h-5 overflow-hidden rounded ring-1 ring-edge">
              {preset.colors.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}
            </span>
            <span className="mt-1 block text-xs text-soft group-hover:text-text group-aria-pressed:text-text">{preset.name}</span>
          </button>
        ))}
      </div>
    </Section>
  )
}

function SeedPanel() {
  const { seed, setSeed } = useStudio()
  return (
    <Section title="Seed">
      <div className="flex gap-2">
        <NumberField label="Seed number" value={seed} min={1} max={MAX_SEED} onChange={(v) => setSeed(Math.round(v))}
          className="h-8 w-20 !bg-raised px-2" />
        <Button className="min-w-0 flex-1 !px-2" onClick={() => setSeed(randomSeed())}>
          <Dices size={16} aria-hidden /> Randomize Seed
        </Button>
      </div>
    </Section>
  )
}

export function Sidebar() {
  return (
    <aside aria-label="Shared controls" className="order-2 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-r">
      <AssetPanel />
      <SeedPanel />
      <PalettePanel />
    </aside>
  )
}
