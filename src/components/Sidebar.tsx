import { Dices, Download, FolderOpen, Plus, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseHex } from '../lib/color'
import { PRESETS, toSwatches } from '../lib/palettes'
import { isFontFile } from '../lib/fontFile'
import { MAX_SEED, randomSeed } from '../lib/random'
import type { AssetSource, Swatch } from '../lib/types'
import type { Blend } from '../poster/surface'
import { customFont } from '../poster/text'
import { ASPECTS, canvasSize, MAX_SIDE, MIN_SIDE, type AspectId, type BrandSettings } from '../poster/types'
import { addFontFiles } from '../state/fontStore'
import { useStudio } from '../state/StudioContext'
import { download } from '../utils/exportMedia'
import { DEFAULT_IMPORT, presetText, SAMPLE } from '../utils/presetIO'
import { Button, Choice, LinkButton, NumberField, Section, Select, Slider, SwatchPicker, TextField, Toggle } from './controls'
import { EFFECTS } from './effects'
import { FontPicker } from './FontPicker'

function AssetPanel() {
  const { source, asset, error, busy, importOptions: o, patchImport, loadFile, loadSample, setSource, patchCopy } = useStudio()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  // Switching between a file and a wordmark keeps both.
  const fileSource = useRef<AssetSource>(SAMPLE)
  const lastText = useRef<Extract<AssetSource, { kind: 'text' }>>({ kind: 'text', name: 'Wordmark', text: 'heddle', font: 'sans', weight: 700, italic: false })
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
        void addFontFiles(fontFiles).then((family) => family && patchCopy({ font: customFont(family), weight: 0, italic: false }))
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
  }, [loadFile, patchCopy])

  return (
    <Section title="Brand asset">
      <Choice
        label="Brand asset type" value={source.kind === 'text' ? 'text' : 'file'} options={[{ value: 'file', label: 'SVG or image' }, { value: 'text', label: 'Wordmark' }]}
        onChange={(kind) => {
          if (kind === 'text' && source.kind !== 'text') {
            fileSource.current = source
            setSource(lastText.current)
          } else if (kind === 'file' && source.kind === 'text') {
            lastText.current = source
            setSource(fileSource.current)
          }
        }}
      />
      {source.kind === 'text' ? (
        <>
          <TextField label="Wordmark" value={source.text} onChange={(text) => setSource({ ...source, text })} />
          <FontPicker text={source} onChange={(patch) => setSource({ ...source, ...patch })} />
        </>
      ) : (
      <button
        type="button" onClick={() => input.current?.click()}
        className={`flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-3 py-5 text-center transition-colors ${
          dragging ? 'border-text bg-hover' : 'border-edge hover:bg-raised'
        }`}
      >
        <Upload size={18} aria-hidden />
        <span className="font-medium">{dragging ? 'Drop to import' : 'Drop a file or browse'}</span>
        <span className="text-xs text-soft">SVG, PNG or JPG</span>
      </button>
      )}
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
        {!isSample && source.kind !== 'text' && <Button onClick={loadSample}>Use sample</Button>}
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
      {!isSample && (source.kind === 'svg' || (source.kind === 'raster' && o.traceMode === 'color')) && (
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

const DRIVES: { value: BrandSettings['drive']; label: string; hint: string }[] = [
  { value: 'hero', label: 'Hero', hint: 'One large mark, leading the design.' },
  { value: 'mask', label: 'Mask', hint: 'The pattern shows only inside the brand shape.' },
  { value: 'tile', label: 'Tile', hint: 'The brand becomes the building block of the pattern.' },
  { value: 'repel', label: 'Repel', hint: 'Lines and dots flow around the brand shape.' },
  { value: 'scatter', label: 'Scatter', hint: 'Many copies, strewn by the seed.' },
  { value: 'stamp', label: 'Stamp', hint: 'A small mark on the card, or a seal in the corner.' },
  { value: 'none', label: 'Off', hint: 'The brand is not placed separately.' },
]

const BLENDS: Record<Blend, string> = {
  normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', 'soft-light': 'Soft light', difference: 'Difference',
}

function BrandPanel() {
  const { poster, doc, palette, patchBrand, patchLayout } = useStudio()
  const { brand } = poster
  const effect = EFFECTS[poster.mode]
  // Marks inside a pattern take their position from it.
  const inPattern = brand.drive === 'tile' && effect.tiles
  const muted = doc.text.style === 'none' && brand.drive !== 'none'
  const own = effect.showsBrand?.(doc.params) && (brand.drive === 'hero' || brand.drive === 'stamp')
  return (
    <Section title="Brand role">
      <div>
        <Choice label="Brand role" columns={4} value={brand.drive} options={DRIVES} onChange={(drive) => patchBrand({ drive })} />
        <p className="mt-2 text-xs leading-relaxed text-soft">
          {own ? `${effect.label} already draws the brand itself here.` : DRIVES.find((d) => d.value === brand.drive)!.hint}
        </p>
        {muted && !own && (
          <p className="mt-1.5 flex items-center justify-between gap-2 text-xs leading-relaxed">
            Not shown: the text style is Hidden.
            <LinkButton onClick={() => patchLayout({ style: 'free' })}>Show</LinkButton>
          </p>
        )}
      </div>
      {brand.drive !== 'none' && (
        <>
          <Slider label="Scale" value={brand.scale} min={0.1} max={4} step={0.05} defaultValue={1} onChange={(scale) => patchBrand({ scale })} />
          <Slider label="Rotation" unit="°" value={brand.rotate} min={-180} max={180} defaultValue={0} onChange={(rotate) => patchBrand({ rotate })} />
          {!inPattern && (
            <>
              <Slider label="Move across" value={brand.x} min={-0.5} max={0.5} step={0.01} defaultValue={0} onChange={(x) => patchBrand({ x })} />
              <Slider label="Move down" value={brand.y} min={-0.5} max={0.5} step={0.01} defaultValue={0} onChange={(y) => patchBrand({ y })} />
            </>
          )}
          {brand.drive === 'repel' && (
            <>
              <Slider label="Clear distance" value={brand.clearance} min={0} max={0.3} step={0.01} defaultValue={0.08} onChange={(clearance) => patchBrand({ clearance })} />
              <Toggle label="Show the brand" checked={brand.showBrand} onChange={(showBrand) => patchBrand({ showBrand })} />
            </>
          )}
          {!inPattern && brand.drive !== 'mask' && (
            <>
              <Slider label="Opacity" value={brand.opacity} min={0} max={1} step={0.05} defaultValue={1} onChange={(opacity) => patchBrand({ opacity })} />
              <Select label="Blend mode" value={brand.blend} options={Object.entries(BLENDS).map(([value, label]) => ({ value: value as Blend, label }))} onChange={(blend) => patchBrand({ blend })} />
            </>
          )}
          {brand.drive !== 'mask' && (
            <Choice
              label="Brand colour" value={brand.color} onChange={(color) => patchBrand({ color })}
              options={[{ value: 'original', label: 'Original' }, { value: 'palette', label: 'Palette' }, { value: 'single', label: 'One colour' }]}
            />
          )}
          {brand.drive !== 'mask' && brand.color === 'single' && (
            <SwatchPicker label="Brand tint" palette={palette} value={brand.tintId} onChange={(tintId) => patchBrand({ tintId })} />
          )}
        </>
      )}
    </Section>
  )
}

function CanvasPanel() {
  const { poster: { canvas }, palette, patchCanvas } = useStudio()
  const size = canvasSize(canvas)
  return (
    <Section title="Canvas">
      <div role="group" aria-label="Aspect ratio" className="grid grid-cols-5 gap-1">
        {[...Object.keys(ASPECTS), 'custom'].map((key) => {
          const id = key as AspectId
          const { w, h, label, name } = id === 'custom' ? { ...size, label: 'Custom', name: 'Custom size' } : ASPECTS[id]
          const on = canvas.aspect === id
          return (
            <button
              key={id} type="button" aria-pressed={on} title={`${name}, ${w} × ${h}`}
              // Custom starts from the current size, so nothing jumps.
              onClick={() => patchCanvas(id === 'custom' ? { aspect: id, customW: size.w, customH: size.h } : { aspect: id })}
              className={`flex h-12 flex-col items-center justify-center gap-1 rounded-md text-[11px] ${on ? 'bg-text font-semibold text-panel' : 'bg-raised text-soft hover:bg-hover hover:text-text'}`}
            >
              <span aria-hidden className={`rounded-[1px] border-[1.5px] border-current ${id === 'custom' ? 'border-dashed' : ''}`} style={{ height: 15 * Math.min(1, h / w), width: 15 * Math.min(1, w / h) }} />
              {label}
            </button>
          )
        })}
      </div>
      {canvas.aspect === 'custom' && (
        <div className="flex items-center gap-2 text-soft">
          <NumberField label="Canvas width" value={canvas.customW} min={MIN_SIDE} max={MAX_SIDE} onChange={(v) => patchCanvas({ customW: Math.round(v) })} className="h-8 w-full min-w-0 !bg-raised px-2 text-text" />
          ×
          <NumberField label="Canvas height" value={canvas.customH} min={MIN_SIDE} max={MAX_SIDE} onChange={(v) => patchCanvas({ customH: Math.round(v) })} className="h-8 w-full min-w-0 !bg-raised px-2 text-text" />
        </div>
      )}
      <Slider label="Film grain" value={canvas.grain} min={0} max={1} step={0.01} defaultValue={0.15} onChange={(grain) => patchCanvas({ grain })} />
      <Slider label="Vignette" value={canvas.vignette} min={0} max={1} step={0.01} defaultValue={0} onChange={(vignette) => patchCanvas({ vignette })} />
      <Slider label="Border frame" value={canvas.frame} min={0} max={0.2} step={0.005} defaultValue={0} onChange={(frame) => patchCanvas({ frame })} />
      {canvas.frame > 0 && (
        <SwatchPicker label="Frame colour" palette={palette} value={canvas.frameId} allowAuto onChange={(frameId) => patchCanvas({ frameId })} />
      )}
    </Section>
  )
}

function PresetPanel() {
  const { system, loadFile } = useStudio()
  const input = useRef<HTMLInputElement>(null)
  return (
    <Section title="Brand system preset">
      <div className="flex gap-2">
        <Button className="flex-1 !px-2" onClick={() => download(presetText(system), `brand-system-${system.poster.mode}-${system.seed}.json`, 'application/json')}>
          <Download size={16} aria-hidden /> Save
        </Button>
        <Button className="flex-1 !px-2" onClick={() => input.current?.click()}>
          <FolderOpen size={16} aria-hidden /> Load
        </Button>
      </div>
      <input
        ref={input} type="file" hidden accept=".json,application/json" aria-label="Preset file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void loadFile(file)
          e.target.value = ''
        }}
      />
      <p className="text-xs leading-relaxed text-soft">Holds the brand asset, palette, seed, every engine’s settings, text and motion. Loading one replaces the current setup.</p>
    </Section>
  )
}

export function Sidebar() {
  const { tab } = useStudio()
  return (
    <aside aria-label="Brand and canvas" className="order-2 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-r">
      <AssetPanel />
      {tab !== 'three' && <BrandPanel />}
      <SeedPanel />
      <PalettePanel />
      <CanvasPanel />
      <PresetPanel />
    </aside>
  )
}
