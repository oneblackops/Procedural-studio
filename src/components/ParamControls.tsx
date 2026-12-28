import { DEFAULT_FX, fxOn } from '../poster/fx'
import { textBoxSize } from '../poster/render'
import { MIN_BOX, SOLID, type Align, type Control, type FxSettings, type LayoutSettings, type ParamValue } from '../poster/types'
import { useStudio } from '../state/StudioContext'
import { Choice, LinkButton, PlacementPad, Section, Select, Slider, SwatchPicker, TextField, Toggle } from './controls'
import { EFFECTS } from './effects'
import { FontPicker } from './FontPicker'

/** Builds an engine's controls from its description. */
function EnginePanel() {
  const { poster, doc, palette, patchParams, resetEngine } = useStudio()
  const { label, controls, defaults } = EFFECTS[poster.mode]
  const { params } = doc
  // Engines with points that can be dragged on the canvas.
  const points = poster.mode === 'mesh' ? 'points' : poster.mode === 'grid' && params.tags && params.tagMode === 'edge' ? 'tagPoints' : null
  const muted = doc.text.style === 'none' && EFFECTS[poster.mode].usesTags && params.tags

  const render = (c: Control, index: number) => {
    if (c.when && !c.when(params as never)) return null
    if (c.type === 'heading') return <h3 key={index} className="mt-2 border-t border-line pt-3 text-xs font-semibold">{c.label}</h3>
    const set = (next: ParamValue) => patchParams({ [c.key]: next })
    const value = params[c.key]
    if (c.type === 'toggle') return <Toggle key={c.key} label={c.label} checked={value as boolean} onChange={set} />
    if (c.type === 'text') return <TextField key={c.key} label={c.label} rows={1} value={value as string} onChange={(v) => set(v.replace(/\n/g, ''))} />
    if (c.type === 'swatch') return <SwatchPicker key={c.key} label={c.label} palette={palette} value={value as string} allowAuto onChange={set} />
    if (c.type === 'choice') {
      return (
        <div key={c.key}>
          <div className="mb-1.5 text-soft">{c.label}</div>
          <Choice label={c.label} columns={c.columns} value={value as string} options={c.options} onChange={set} />
        </div>
      )
    }
    const whole = (c.step ?? 1) >= 1
    return (
      <Slider
        key={c.key} label={c.label} unit={c.unit} min={c.min} max={c.max} step={c.step} value={value as number}
        defaultValue={defaults[c.key] as number} onChange={(v) => set(whole ? Math.round(v) : v)}
      />
    )
  }
  return (
    <Section title={label} action={poster.mode !== SOLID && <LinkButton onClick={resetEngine}>Reset engine</LinkButton>}>
      {controls.map(render)}
      {muted && <p className="text-xs leading-relaxed text-soft">Badges are hidden while the text style is Hidden.</p>}
      {points && !muted && (
        <div className="flex items-center justify-between gap-2 text-xs text-soft">
          Drag the circles on the Brand Systems canvas to move {points === 'points' ? 'colours' : 'badges'}.
          {(params[points] as number[]).length > 0 && <LinkButton onClick={() => patchParams({ [points]: [] })}>Undo moves</LinkButton>}
        </div>
      )}
    </Section>
  )
}

const STYLES: { value: LayoutSettings['style']; label: string }[] = [
  { value: 'none', label: 'Hidden' }, { value: 'free', label: 'Plain' }, { value: 'panel', label: 'Panel' },
  { value: 'card', label: 'Card' }, { value: 'glass', label: 'Glass' }, { value: 'banner', label: 'Banner' },
]
const titled = <T extends string>(values: T[]) => values.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))

/** Where the block sits: anchors, then a nudge from there. */
function PlacementControls() {
  const { doc: { text }, patchLayout } = useStudio()
  const { style, across, position } = text
  // Loose words read best aligned to the side they sit on; cards keep their own alignment.
  const go = (next: Align, down: LayoutSettings['position']) => {
    const moved = next !== across
    patchLayout({
      across: next, position: down, ...(moved && { x: 0 }), ...(down !== position && { y: 0 }),
      ...(next === across && down === position && { x: 0, y: 0 }),
      ...(moved && style !== 'card' && style !== 'glass' && { align: next }),
    })
  }
  return (
    <>
      <h3 className="mt-2 border-t border-line pt-3 text-xs font-semibold">Alignment and placement</h3>
      <div className="flex items-center gap-3">
        <PlacementPad across={across} down={position} onChange={go} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Choice label="Horizontal placement" value={across} options={titled<Align>(['left', 'center', 'right'])} onChange={(v) => go(v, position)} />
          <Choice label="Vertical placement" value={position} options={titled<LayoutSettings['position']>(['top', 'middle', 'bottom'])} onChange={(v) => go(across, v)} />
        </div>
      </div>
      <Slider label="Offset X" value={text.x} min={-0.5} max={0.5} step={0.01} defaultValue={0} onChange={(x) => patchLayout({ x })} />
      <Slider label="Offset Y" value={text.y} min={-0.5} max={0.5} step={0.01} defaultValue={0} onChange={(y) => patchLayout({ y })} />
      <div>
        <div className="mb-1.5 text-soft">Text alignment</div>
        <Choice label="Text alignment" value={text.align} options={titled<Align>(['left', 'center', 'right'])} onChange={(align) => patchLayout({ align })} />
      </div>
    </>
  )
}

/** Colour, opacity and size of the box behind the words. */
function BoxControls() {
  const { doc, asset, palette, patchCopy, patchLayout } = useStudio()
  const { text } = doc
  // While the box fits its words, the sliders show the size it has, and start from there.
  const now = textBoxSize(doc, asset) ?? { w: 0.5, h: 0.2 }
  const percent = (share: number) => Math.round(share * 100)
  const opacity = text.boxOpacity >= 0 ? text.boxOpacity : text.style === 'glass' ? (EFFECTS[doc.mode].vector ? 0.6 : 0.24) : 1
  return (
    <>
      <h3 className="mt-2 border-t border-line pt-3 text-xs font-semibold">Text background</h3>
      <SwatchPicker label="Background colour" palette={palette} value={text.boxId} allowAuto allowCustom onChange={(boxId) => patchCopy({ boxId })} />
      <Slider label="Background opacity" unit="%" value={percent(opacity)} min={0} max={100} defaultValue={-100} onChange={(v) => patchCopy({ boxOpacity: v < 0 ? -1 : v / 100 })} />
      <Slider label="Box width" unit="%" value={percent(text.boxW || now.w)} min={MIN_BOX.w * 100} max={100} defaultValue={0} onChange={(v) => patchCopy({ boxW: v / 100 })} />
      <Slider label="Box height" unit="%" value={percent(text.boxH || now.h)} min={MIN_BOX.h * 100} max={100} defaultValue={0} onChange={(v) => patchCopy({ boxH: v / 100 })} />
      <div className="flex items-center justify-between gap-2 text-xs text-soft">
        {text.boxW || text.boxH ? 'Box size is set by hand.' : 'The box fits its words.'}
        {(text.boxW > 0 || text.boxH > 0 || text.width !== 1) && (
          <LinkButton onClick={() => { patchCopy({ boxW: 0, boxH: 0 }); patchLayout({ width: 1 }) }}>Fit to words</LinkButton>
        )}
      </div>
    </>
  )
}

function TextPanel() {
  const { poster, doc, palette, patchCopy, patchLayout } = useStudio()
  const { copy } = poster
  const { text } = doc
  const { usesTags, holdsText } = EFFECTS[poster.mode]
  // These engines spell the headline out as their pattern, with or without a text block.
  const inEngine = poster.mode === 'type' || (poster.mode === 'ascii' && Boolean(doc.params.letters))
  const shown = text.style !== 'none'
  const boxed = text.style !== 'none' && text.style !== 'free'
  return (
    <Section title="Text and brand overlay">
      <Choice label="Text style" columns={3} value={text.style} options={STYLES} onChange={(style) => patchLayout({ style })} />
      {!shown && <p className="text-xs leading-relaxed text-soft">Words, labels and the brand mark are hidden. Only the artwork is drawn.</p>}
      {(shown || inEngine) && (
        <>
          <TextField label="Headline" value={copy.headline} onChange={(headline) => patchCopy({ headline })} />
          {shown && <TextField label="Subheadline" value={copy.sub} onChange={(sub) => patchCopy({ sub })} />}
          {shown && usesTags && doc.params.tags && (
            <TextField label="Badges, one per line" rows={4} value={copy.tags} onChange={(tags) => patchCopy({ tags })} />
          )}
          <FontPicker text={copy} onChange={patchCopy} />
        </>
      )}
      {shown && (
        <>
          <Slider label="Text size" value={text.size} min={0.4} max={2.5} step={0.05} defaultValue={1} onChange={(size) => patchLayout({ size })} />
          {text.style === 'free' && !holdsText && (
            <Slider label="Block width" value={text.width} min={0.35} max={1.3} step={0.01} defaultValue={1} onChange={(width) => patchLayout({ width })} />
          )}
          <SwatchPicker label="Text colour" palette={palette} value={text.inkId} allowAuto allowCustom onChange={(inkId) => patchCopy({ inkId })} />
          {boxed && <BoxControls />}
          {boxed && text.style !== 'banner' && <Slider label="Corner radius" value={text.corner} min={0} max={0.1} step={0.002} defaultValue={0} onChange={(corner) => patchLayout({ corner })} />}
          {(text.style === 'card' || text.style === 'glass') && <Toggle label="Short rules" checked={text.rule} onChange={(rule) => patchLayout({ rule })} />}
          <PlacementControls />
        </>
      )}
    </Section>
  )
}

function ColorPanel() {
  const { doc, palette, patchColors } = useStudio()
  return (
    <Section title="Colour roles">
      <SwatchPicker label="Background" palette={palette} value={doc.colors.groundId} allowAuto allowNone onChange={(groundId) => patchColors({ groundId })} />
      <SwatchPicker label="Accent" palette={palette} value={doc.colors.accentId} allowAuto onChange={(accentId) => patchColors({ accentId })} />
    </Section>
  )
}

const SCREENS: { value: FxSettings['mode']; label: string }[] = [
  { value: 'bayer4', label: 'Ordered dither, 4x4' }, { value: 'bayer8', label: 'Ordered dither, 8x8' },
  { value: 'floyd', label: 'Error diffusion (Floyd-Steinberg)' }, { value: 'dots', label: 'Dot halftone' }, { value: 'lines', label: 'Line halftone' },
]

/** Effects over the finished picture. Shared, so they stay on when the engine changes. */
function FxPanel() {
  const { poster: { fx }, palette, patchFx } = useStudio()
  const slider = (key: 'size' | 'angle' | 'contrast' | 'threshold' | 'mix' | 'shift' | 'splitAngle' | 'falloff', label: string, min: number, max: number, step: number, unit?: string) => (
    <Slider label={label} unit={unit} min={min} max={max} step={step} value={fx[key]} defaultValue={DEFAULT_FX[key]} onChange={(v) => patchFx({ [key]: v })} />
  )
  return (
    <Section title="Post-FX" closed={!fxOn(fx)} action={(fx.screen || fx.split) && <LinkButton onClick={() => patchFx(DEFAULT_FX)}>Reset</LinkButton>}>
      <Toggle label="Halftone & dither" checked={fx.screen} onChange={(screen) => patchFx({ screen })} />
      {fx.screen && (
        <>
          <Select label="Effect" hideLabel value={fx.mode} options={SCREENS} onChange={(mode) => patchFx({ mode })} />
          {slider('size', 'Dot size', 2, 40, 1)}
          {(fx.mode === 'dots' || fx.mode === 'lines') && slider('angle', 'Screen angle', 0, 180, 1, '°')}
          {slider('contrast', 'Contrast', 0.2, 4, 0.05)}
          {slider('threshold', 'Threshold', -1, 1, 0.02)}
          {slider('mix', 'Mix', 0, 1, 0.01)}
          <Choice
            label="Dither colours" value={fx.color} onChange={(color) => patchFx({ color })}
            options={[{ value: 'mono', label: 'Two colours' }, { value: 'palette', label: 'Full palette' }]}
          />
          {fx.color === 'mono' && (
            <>
              <SwatchPicker label="Dark areas" palette={palette} value={fx.darkId} allowAuto allowCustom onChange={(darkId) => patchFx({ darkId })} />
              <SwatchPicker label="Light areas" palette={palette} value={fx.lightId} allowAuto allowCustom onChange={(lightId) => patchFx({ lightId })} />
            </>
          )}
        </>
      )}
      <Toggle label="Chromatic aberration" checked={fx.split} onChange={(split) => patchFx({ split })} />
      {fx.split && (
        <>
          {slider('shift', 'Distance', 0, 60, 1)}
          <Choice
            label="Split direction" value={fx.direction} onChange={(direction) => patchFx({ direction })}
            options={[{ value: 'radial', label: 'From centre' }, { value: 'linear', label: 'One angle' }]}
          />
          {fx.direction === 'linear' && slider('splitAngle', 'Split angle', -180, 180, 1, '°')}
          {slider('falloff', 'Sharp centre', 0, 1, 0.01)}
        </>
      )}
      <p className="text-xs leading-relaxed text-soft">Works on every engine and in all three tabs. SVG and Lottie files leave Post-FX out.</p>
    </Section>
  )
}

export function ParamControls() {
  return (
    <>
      <EnginePanel />
      <TextPanel />
      <ColorPanel />
      <FxPanel />
    </>
  )
}
