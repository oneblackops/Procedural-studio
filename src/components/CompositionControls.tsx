import type { Align, BrandSettings, TextSettings } from '../poster/types'
import type { Blend } from '../poster/surface'
import { useStudio } from '../state/StudioContext'
import { Choice, Section, Slider, SwatchPicker, TextField, Toggle } from './controls'
import { defaultBrand, EFFECTS } from './effects'
import { FontPicker } from './FontPicker'

const PLACEMENTS: { value: BrandSettings['placement']; label: string }[] = [
  { value: 'none', label: 'Off' },
  { value: 'hero', label: 'Hero' },
  { value: 'stamp', label: 'Stamp' },
  { value: 'tile', label: 'Tiled' },
  { value: 'scatter', label: 'Scattered' },
]

const BLENDS: { value: Blend; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'difference', label: 'Difference' },
]

const SHOW_LABEL = { free: 'Show text', card: 'Show card', banner: 'Show banner', cutout: 'Show wordmark' }

export function CompositionControls() {
  const { poster, palette, patchText, patchBrand, patchColors } = useStudio()
  const { mode } = poster
  const effect = EFFECTS[mode]
  const text = poster.text[mode]
  const brand = poster.brand[mode]
  const colors = poster.colors[mode]
  const base = defaultBrand(mode)
  // Banners and cutouts have a fixed place; everything else can move.
  const movable = effect.textStyle === 'free' || effect.textStyle === 'card'

  return (
    <>
      <Section title="Text">
        <Toggle label={SHOW_LABEL[effect.textStyle]} checked={text.show} onChange={(show) => patchText({ show })} />
        {text.show && (
          <>
            <TextField label={effect.textStyle === 'cutout' ? 'Wordmark' : 'Headline'} value={text.headline} onChange={(headline) => patchText({ headline })} />
            <TextField label="Subheadline" value={text.sub} onChange={(sub) => patchText({ sub })} />
          </>
        )}
        {effect.usesTags && (
          <TextField label="Badge tags, one per line" rows={4} value={text.tags} onChange={(tags) => patchText({ tags })} />
        )}
        {text.show && (
          <>
            <FontPicker text={text} onChange={patchText} />
            <Choice
              label="Text alignment" value={text.align} onChange={(align) => patchText({ align })}
              options={(['left', 'center', 'right'] as Align[]).map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))}
            />
            {movable && (
              <Choice
                label="Text position" value={text.position} onChange={(position) => patchText({ position })}
                options={(['top', 'middle', 'bottom'] as TextSettings['position'][]).map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))}
              />
            )}
            <Slider label="Text size" value={text.size} min={0.4} max={2.5} step={0.05} defaultValue={1} onChange={(size) => patchText({ size })} />
            {effect.textStyle === 'free' && (
              <Toggle label="Solid panel behind text" checked={text.panel} onChange={(panel) => patchText({ panel })} />
            )}
          </>
        )}
      </Section>

      <Section title="Brand placement">
        <Choice label="Brand placement" columns={3} value={brand.placement} options={PLACEMENTS} onChange={(placement) => patchBrand({ placement })} />
        {brand.placement !== 'none' && (
          <>
            <Slider label="Scale" value={brand.scale} min={0.1} max={4} step={0.05} defaultValue={base.scale} onChange={(scale) => patchBrand({ scale })} />
            <Slider label="Opacity" value={brand.opacity} min={0} max={1} step={0.05} defaultValue={base.opacity} onChange={(opacity) => patchBrand({ opacity })} />
            <Slider label="Rotation" unit="°" value={brand.rotate} min={-180} max={180} defaultValue={base.rotate} onChange={(rotate) => patchBrand({ rotate })} />
            <Slider label="Move across" value={brand.x} min={-0.5} max={0.5} step={0.01} defaultValue={base.x} onChange={(x) => patchBrand({ x })} />
            <Slider label="Move down" value={brand.y} min={-0.5} max={0.5} step={0.01} defaultValue={base.y} onChange={(y) => patchBrand({ y })} />
            <label className="flex items-center justify-between text-soft">
              Blend mode
              <select
                value={brand.blend} onChange={(e) => patchBrand({ blend: e.target.value as Blend })}
                className="h-8 rounded-md bg-raised px-2 text-text"
              >
                {BLENDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
            </label>
            <Choice
              label="Brand colour" value={brand.color} onChange={(color) => patchBrand({ color })}
              options={[{ value: 'original', label: 'Original' }, { value: 'palette', label: 'Palette' }, { value: 'single', label: 'One colour' }]}
            />
            {brand.color === 'single' && (
              <SwatchPicker label="Brand tint" palette={palette} value={brand.tintId} onChange={(tintId) => patchBrand({ tintId })} />
            )}
          </>
        )}
      </Section>

      {mode !== 'hand' && (
        <Section title="Colour">
          <SwatchPicker label="Background" palette={palette} value={colors.groundId} allowAuto onChange={(groundId) => patchColors({ groundId })} />
          <SwatchPicker label="Accent" palette={palette} value={colors.accentId} allowAuto onChange={(accentId) => patchColors({ accentId })} />
        </Section>
      )}
    </>
  )
}
