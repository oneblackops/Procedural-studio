import type { Control, Effect, ModeId } from '../poster/types'
import { useStudio } from '../state/StudioContext'
import { Choice, Section, Slider, Toggle } from './controls'
import { defaultBrand, defaultText, EFFECTS } from './effects'
import { HandDrawnControls } from './effects/HandDrawnControls'

/** Builds a mode's controls from its description. */
export function ParamControls() {
  const { poster, patchParams, patchText, patchBrand, patchColors } = useStudio()
  if (poster.mode === 'hand') return <HandDrawnControls />

  const effect = EFFECTS[poster.mode] as Effect<ModeId>
  const params = poster.params[poster.mode] as unknown as Record<string, number | boolean | string>
  const defaults = effect.defaults as unknown as typeof params
  const reset = () => {
    patchParams(effect.defaults)
    patchText(defaultText(poster.mode))
    patchBrand(defaultBrand(poster.mode))
    patchColors({ groundId: 'auto', accentId: 'auto' })
  }

  return (
    <Section
      title={effect.label}
      action={
        <button type="button" onClick={reset} className="rounded px-1.5 py-1 text-xs text-soft hover:bg-raised hover:text-text">
          Reset mode
        </button>
      }
    >
      {(effect.controls as Control<never>[]).map((c) => {
        if (c.when && !c.when(params as never)) return null
        const key = c.key as string
        const value = params[key]
        const set = (next: number | boolean | string) => patchParams({ [key]: next })
        if (c.type === 'toggle') return <Toggle key={key} label={c.label} checked={value as boolean} onChange={set} />
        if (c.type === 'choice') {
          return (
            <div key={key}>
              <div className="mb-1.5 text-soft">{c.label}</div>
              <Choice label={c.label} columns={c.columns} value={value as string} options={c.options} onChange={set} />
            </div>
          )
        }
        const whole = (c.step ?? 1) >= 1
        return (
          <Slider
            key={key} label={c.label} unit={c.unit} min={c.min} max={c.max} step={c.step} value={value as number}
            defaultValue={defaults[key] as number} onChange={(v) => set(whole ? Math.round(v) : v)}
          />
        )
      })}
    </Section>
  )
}
