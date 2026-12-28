import { Plus, X } from 'lucide-react'
import type { CurveId, Track } from '../../poster/types'
import { useStudio } from '../../state/StudioContext'
import { Button, LinkButton, Section, Select, Slider } from '../controls'
import { CURVES, newTrack, targetsFor, type Target } from './curves'

const curveOptions = (Object.keys(CURVES) as CurveId[]).map((value) => ({ value, label: CURVES[value] }))

function TargetSelect({ value, groups, onChange }: { value: string; groups: { label: string; list: Target[] }[]; onChange: (id: string) => void }) {
  const known = groups.some((g) => g.list.some((x) => x.id === value))
  return (
    <select aria-label="Animated parameter" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md bg-raised px-2 font-medium">
      {!known && <option value={value}>Not in use with these settings</option>}
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.list.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

/** Assigns curves to the open engine's parameters. */
export function DriverPanel() {
  const { doc, motion, setTracks, resetTracks } = useStudio()
  const { mode } = doc
  const tracks = motion.tracks[mode]
  const { engine, common, effects } = targetsFor(mode, doc.params, doc.fx)
  const groups = [{ label: 'Engine', list: engine }, { label: 'Brand and text', list: common }, ...(effects.length ? [{ label: 'Post-FX', list: effects }] : [])]
  const all = [...engine, ...common, ...effects]
  const patch = (id: string, change: Partial<Track>) => setTracks(mode, (list) => list.map((t) => (t.id === id ? { ...t, ...change } : t)))
  const add = () => {
    const free = all.find((x) => !tracks.some((t) => t.target === x.id)) ?? all[0]
    setTracks(mode, (list) => [...list, newTrack({ target: free.id, curve: free.cyclic ? 'linear' : 'sine', amount: free.cyclic ? 1 : 0.3, rate: 1 })])
  }

  return (
    <Section title="Animation drivers" action={<LinkButton onClick={() => resetTracks(mode)}>Reset</LinkButton>}>
      {tracks.length === 0 && <p className="leading-relaxed text-soft">Nothing moves yet. Add a driver and choose what it animates.</p>}
      <ul className="flex flex-col gap-3">
        {tracks.map((t) => {
          const target = all.find((x) => x.id === t.target)
          const steps = t.target === 'seed' || (t.curve === 'step' && !target?.endless)
          // Continuous turns always cover the full circle, so only their direction can change.
          const turns = target?.cyclic && (target.endless || t.curve !== 'sine')
          return (
            <li key={t.id} className="flex flex-col gap-2.5 rounded-lg border border-line p-3">
              <div className="flex items-center gap-1.5">
                <TargetSelect
                  value={t.target} groups={groups}
                  onChange={(id) => {
                    const next = all.find((x) => x.id === id)
                    if (next?.endless) patch(t.id, { target: id, curve: 'linear', rate: steps ? 1 : t.rate })
                    else patch(t.id, id === 'seed' ? { target: id, curve: 'step', rate: Math.max(4, t.rate) } : { target: id, curve: t.target === 'seed' ? (next?.cyclic ? 'linear' : 'sine') : t.curve, rate: t.target === 'seed' ? 1 : t.rate })
                  }}
                />
                <button type="button" onClick={() => setTracks(mode, (list) => list.filter((x) => x.id !== t.id))} aria-label={`Remove driver for ${target?.label ?? 'unused parameter'}`}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-soft hover:bg-raised hover:text-text">
                  <X size={14} aria-hidden />
                </button>
              </div>
              {t.target !== 'seed' && !target?.endless && <Select label="Curve" value={t.curve} options={curveOptions} onChange={(curve) => patch(t.id, { curve })} />}
              {t.target !== 'seed' && !turns && (
                <Slider label="Amount" value={t.amount} min={-1} max={1} step={0.01} defaultValue={0.3} onChange={(amount) => patch(t.id, { amount })} />
              )}
              {turns && (
                <Select label="Direction" value={t.amount < 0 ? 'back' : 'on'} options={[{ value: 'on', label: 'Forward' }, { value: 'back', label: 'Backward' }]}
                  onChange={(d) => patch(t.id, { amount: d === 'back' ? -1 : 1 })} />
              )}
              <Slider label={steps ? 'Steps per loop' : 'Cycles per loop'} value={t.rate} min={steps ? 2 : 1} max={steps ? 24 : 8}
                onChange={(v) => patch(t.id, { rate: Math.round(v) })} />
            </li>
          )
        })}
      </ul>
      <Button onClick={add} disabled={tracks.length >= 12}><Plus size={16} aria-hidden /> Add driver</Button>
    </Section>
  )
}
