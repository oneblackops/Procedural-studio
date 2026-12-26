import type { FillStyle, LayoutMode, VectorSettings } from '../../lib/types'
import { useStudio } from '../../state/StudioContext'
import { Choice, Section, Slider, SwatchPicker, Toggle } from '../controls'
import { DEFAULT_VECTOR } from './handDrawn'

const FILLS: { value: FillStyle; label: string }[] = [
  { value: 'hachure', label: 'Hachure' },
  { value: 'cross-hatch', label: 'Cross' },
  { value: 'zigzag', label: 'Zigzag' },
  { value: 'zigzag-line', label: 'Waves' },
  { value: 'dots', label: 'Dots' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'solid', label: 'Solid' },
  { value: 'none', label: 'None' },
]

const LAYOUTS: { value: LayoutMode; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'mirror-x', label: 'Mirror ↔' },
  { value: 'mirror-y', label: 'Mirror ↕' },
  { value: 'quad', label: 'Four-way' },
  { value: 'radial', label: 'Radial' },
  { value: 'grid', label: 'Grid' },
]

/** Mode A's controls. The other modes describe theirs as data. */
export function HandDrawnControls() {
  const { poster, patchParams, palette } = useStudio()
  const s = poster.params.hand
  const set = (patch: Partial<VectorSettings>) => patchParams(patch)
  const d = DEFAULT_VECTOR
  const hatched = s.fillStyle !== 'solid' && s.fillStyle !== 'none'
  const repeated = s.layout !== 'single'
  return (
    <>
      <Section
        title="Line"
        action={
          <button type="button" className="rounded px-1.5 py-1 text-xs text-soft hover:bg-raised hover:text-text"
            onClick={() => set(DEFAULT_VECTOR)}>
            Reset all
          </button>
        }
      >
        <Slider label="Wobble" value={s.wobble} min={0} max={80} defaultValue={d.wobble} onChange={(wobble) => set({ wobble })} />
        <Slider label="Wobble size" value={s.wobbleScale} min={60} max={600} step={5} defaultValue={d.wobbleScale} onChange={(wobbleScale) => set({ wobbleScale })} />
        <Slider label="Roughness" value={s.roughness} min={0} max={6} step={0.1} defaultValue={d.roughness} onChange={(roughness) => set({ roughness })} />
        <Slider label="Bowing" value={s.bowing} min={0} max={10} step={0.1} defaultValue={d.bowing} onChange={(bowing) => set({ bowing })} />
        <Slider label="Stroke weight" value={s.strokeWidth} min={0.5} max={20} step={0.5} defaultValue={d.strokeWidth} onChange={(strokeWidth) => set({ strokeWidth })} />
        <Toggle label="Outline shapes" checked={s.outline} onChange={(outline) => set({ outline })} />
        <Toggle label="Double stroke" checked={s.doubleStroke} onChange={(doubleStroke) => set({ doubleStroke })} />
      </Section>

      <Section title="Fill">
        <Choice label="Fill style" columns={4} value={s.fillStyle} options={FILLS} onChange={(fillStyle) => set({ fillStyle })} />
        {hatched && (
          <>
            <Slider label="Gap" value={s.hachureGap} min={4} max={50} step={0.5} defaultValue={d.hachureGap} onChange={(hachureGap) => set({ hachureGap })} />
            <Slider label="Angle" unit="°" value={s.hachureAngle} min={-90} max={90} defaultValue={d.hachureAngle} onChange={(hachureAngle) => set({ hachureAngle })} />
            <Slider label="Fill weight" value={s.fillWeight} min={0.5} max={20} step={0.5} defaultValue={d.fillWeight} onChange={(fillWeight) => set({ fillWeight })} />
            <Toggle label="Opaque shapes" checked={s.backing} onChange={(backing) => set({ backing })} />
            {s.backing && (
              <Slider label="Tint behind fill" value={s.backingTint} min={0} max={1} step={0.05} defaultValue={d.backingTint} onChange={(backingTint) => set({ backingTint })} />
            )}
          </>
        )}
      </Section>

      <Section title="Colour">
        <Choice
          label="Colour source" value={s.colorMode} onChange={(colorMode) => set({ colorMode })}
          options={[{ value: 'palette', label: 'Palette' }, { value: 'shuffle', label: 'Shuffle' }, { value: 'original', label: 'Original' }]}
        />
        <SwatchPicker label="Outline" palette={palette} value={s.outlineId} onChange={(outlineId) => set({ outlineId })} />
        <SwatchPicker label="Paper" palette={palette} value={s.transparent ? 'none' : s.paperId} allowNone
          onChange={(id) => set(id === 'none' ? { transparent: true } : { paperId: id, transparent: false })} />
      </Section>

      <Section title="Repeat">
        <Choice label="Repeat layout" columns={3} value={s.layout} options={LAYOUTS} onChange={(layout) => set({ layout })} />
        {s.layout === 'radial' && (
          <>
            <Slider label="Copies" value={s.radialCount} min={2} max={24} defaultValue={d.radialCount} onChange={(v) => set({ radialCount: Math.round(v) })} />
            <Slider label="Radius" value={s.radialRadius} min={0} max={1600} step={10} defaultValue={d.radialRadius} onChange={(radialRadius) => set({ radialRadius })} />
          </>
        )}
        {s.layout === 'grid' && (
          <>
            <Slider label="Columns" value={s.cols} min={1} max={8} defaultValue={d.cols} onChange={(v) => set({ cols: Math.round(v) })} />
            <Slider label="Rows" value={s.rows} min={1} max={8} defaultValue={d.rows} onChange={(v) => set({ rows: Math.round(v) })} />
          </>
        )}
        {repeated && s.layout !== 'radial' && (
          <Slider label="Spacing" value={s.spacing} min={-0.6} max={1} step={0.05} defaultValue={d.spacing} onChange={(spacing) => set({ spacing })} />
        )}
        {(s.layout === 'radial' || s.layout === 'grid') && (
          <Toggle label="Flip every other copy" checked={s.alternateFlip} onChange={(alternateFlip) => set({ alternateFlip })} />
        )}
        <Slider label="Size" value={s.zoom} min={0.3} max={4} step={0.05} defaultValue={d.zoom} onChange={(zoom) => set({ zoom })} />
        <Slider label="Rotate" unit="°" value={s.rotate} min={-180} max={180} defaultValue={d.rotate} onChange={(rotate) => set({ rotate })} />
        {repeated && (
          <>
            <Slider label="Scatter" value={s.scatter} min={0} max={1} step={0.05} defaultValue={d.scatter} onChange={(scatter) => set({ scatter })} />
            <Toggle label="Redraw each copy" checked={s.redrawCopies} onChange={(redrawCopies) => set({ redrawCopies })} />
          </>
        )}
      </Section>
    </>
  )
}
