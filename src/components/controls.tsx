import { useId, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import type { Swatch } from '../lib/types'

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0">
      <div className="mb-3 flex min-h-6 items-center justify-between">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {action}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Text field that only commits valid numbers, so half-typed values never reach the artwork. */
export function NumberField(props: {
  id?: string; label?: string; value: number; min: number; max: number; className?: string
  onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    const parsed = parseFloat(draft ?? '')
    if (Number.isFinite(parsed)) props.onChange(clamp(parsed, props.min, props.max))
    setDraft(null)
  }
  return (
    <input
      id={props.id}
      aria-label={props.label}
      type="number"
      min={props.min}
      max={props.max}
      step="any"
      className={`number rounded bg-transparent font-mono tabular-nums hover:bg-raised focus:bg-raised ${props.className ?? ''}`}
      value={draft ?? props.value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== null && commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') setDraft(null)
      }}
    />
  )
}

export function Slider(props: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string
  defaultValue?: number; onChange: (value: number) => void
}) {
  const id = useId()
  const { value, min, max, step = 1, defaultValue } = props
  const fill = `${((clamp(value, min, max) - min) / (max - min)) * 100}%`
  return (
    <div>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-soft">{props.label}</label>
        <span className="flex items-center font-mono text-xs text-soft">
          <NumberField
            label={`${props.label} value`} value={value} min={min} max={max} onChange={props.onChange}
            className="w-14 px-1 py-0.5 text-right text-xs text-text"
          />
          {props.unit}
        </span>
      </div>
      <input
        id={id} type="range" className="range" min={min} max={max} step={step} value={value}
        style={{ '--fill': fill } as CSSProperties}
        title={defaultValue === undefined ? undefined : 'Double-click to reset'}
        onChange={(e) => props.onChange(e.target.valueAsNumber)}
        onDoubleClick={() => defaultValue !== undefined && props.onChange(defaultValue)}
      />
    </div>
  )
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="flex min-h-6 w-full items-center justify-between rounded text-left text-soft hover:text-text"
    >
      {label}
      <span className={`relative h-4.5 w-8 shrink-0 rounded-full transition-colors ${checked ? 'bg-text' : 'bg-[#4a4a4a]'}`}>
        <span
          className={`absolute top-0.5 left-0.5 size-3.5 rounded-full transition-transform ${checked ? 'translate-x-3.5 bg-panel' : 'bg-text'}`}
        />
      </span>
    </button>
  )
}

export function Choice<T extends string>(props: {
  label: string; value: T; options: { value: T; label: string }[]; columns?: number; onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={props.label}
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${props.columns ?? props.options.length}, minmax(0, 1fr))` }}
    >
      {props.options.map((o) => (
        <button
          key={o.value} type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}
          className={`h-8 rounded-md px-1 text-xs transition-colors ${
            o.value === props.value ? 'bg-text font-semibold text-panel' : 'bg-raised text-soft hover:bg-hover hover:text-text'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function TextField(props: { label: string; value: string; rows?: number; onChange: (value: string) => void }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-soft">{props.label}</label>
      <textarea
        id={id} rows={props.rows ?? 2} value={props.value} onChange={(e) => props.onChange(e.target.value)}
        className="block w-full resize-y rounded-md bg-raised px-2.5 py-2 leading-snug"
      />
    </div>
  )
}

export function SwatchPicker(props: {
  label: string; palette: Swatch[]; value: string; allowNone?: boolean; allowAuto?: boolean; onChange: (id: string) => void
}) {
  const known = props.value === 'none' || props.palette.some((c) => c.id === props.value)
  const active = known ? props.value : props.allowAuto ? 'auto' : props.allowNone ? 'none' : props.palette[0].id
  const ring = (on: boolean) => (on ? 'ring-2 ring-text ring-offset-2 ring-offset-panel' : 'ring-1 ring-edge')
  return (
    <div role="group" aria-label={props.label}>
      <div className="mb-2 text-soft">{props.label}</div>
      <div className="flex flex-wrap gap-2">
        {props.allowAuto && (
          <button
            type="button" aria-pressed={active === 'auto'} onClick={() => props.onChange('auto')}
            className={`h-6 rounded px-2 text-xs ${active === 'auto' ? 'bg-text font-semibold text-panel' : 'bg-raised text-soft hover:text-text'}`}
          >
            Auto
          </button>
        )}
        {props.allowNone && (
          <button
            type="button" aria-label="No paper, transparent" title="Transparent" aria-pressed={active === 'none'}
            onClick={() => props.onChange('none')} className={`checker size-6 rounded ${ring(active === 'none')}`}
          />
        )}
        {props.palette.map((c) => (
          <button
            key={c.id} type="button" aria-label={`${props.label} ${c.color}`} title={c.color} aria-pressed={active === c.id}
            onClick={() => props.onChange(c.id)} style={{ background: c.color }}
            className={`size-6 rounded ${ring(active === c.id)}`}
          />
        ))}
      </div>
    </div>
  )
}

export function Button({ primary, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button" {...rest}
      className={`inline-flex h-8 items-center justify-center gap-2 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
        primary ? 'bg-text text-panel hover:bg-white' : 'bg-raised text-text hover:bg-hover'
      } ${className}`}
    />
  )
}
