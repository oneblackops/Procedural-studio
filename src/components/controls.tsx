import { ChevronDown } from 'lucide-react'
import { useId, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { parseHex } from '../lib/color'
import type { Swatch } from '../lib/types'

export function Section({ title, action, children, closed = false }: {
  title: string; action?: ReactNode; children: ReactNode; closed?: boolean
}) {
  const [open, setOpen] = useState(!closed)
  return (
    <section className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="min-w-0 flex-1 text-[13px] font-semibold">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-8 w-full items-center gap-1.5 text-left">
            <ChevronDown size={14} aria-hidden className={`shrink-0 text-soft transition-transform ${open ? '' : '-rotate-90'}`} />
            {title}
          </button>
        </h2>
        {open && action}
      </div>
      {open && <div className="flex flex-col gap-3 pt-2 pb-1">{children}</div>}
    </section>
  )
}

export function Select<T extends string | number>(props: {
  label: string; value: T; options: { value: T; label: string }[]; hideLabel?: boolean; className?: string; onChange: (value: T) => void
}) {
  return (
    <label className={`flex items-center justify-between gap-2 text-soft ${props.className ?? ''}`}>
      {!props.hideLabel && props.label}
      <select
        aria-label={props.label} value={props.value} className={`h-8 min-w-0 rounded-md bg-raised px-2 text-text ${props.hideLabel ? 'w-full' : ''}`}
        onChange={(e) => props.onChange(props.options.find((o) => String(o.value) === e.target.value)!.value)}
      >
        {props.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export const LinkButton = (props: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...props} className="rounded px-1.5 py-1 text-xs text-soft hover:bg-raised hover:text-text" />
)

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

const ACROSS = ['left', 'center', 'right'] as const
const DOWN = ['top', 'middle', 'bottom'] as const

/** Nine anchors laid out like the page itself. */
export function PlacementPad(props: {
  across: (typeof ACROSS)[number]; down: (typeof DOWN)[number]; onChange: (across: (typeof ACROSS)[number], down: (typeof DOWN)[number]) => void
}) {
  return (
    <div role="group" aria-label="Quick position" className="grid size-[88px] shrink-0 grid-cols-3 gap-0.5 rounded-md bg-raised p-1">
      {DOWN.flatMap((down) => ACROSS.map((across) => {
        const on = props.across === across && props.down === down
        const name = down === 'middle' && across === 'center' ? 'Center' : `${down} ${across}`
        return (
          <button
            key={down + across} type="button" aria-pressed={on} aria-label={name} title={name[0].toUpperCase() + name.slice(1)}
            onClick={() => props.onChange(across, down)} className={`grid place-items-center rounded ${on ? 'bg-text' : 'hover:bg-hover'}`}
          >
            <span aria-hidden className={`size-1.5 rounded-full ${on ? 'bg-panel' : 'bg-soft'}`} />
          </button>
        )
      }))}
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

/** A colour well with its hex code. Half-typed codes never reach the artwork. */
export function HexField({ label, value, fallback = '#ffffff', className = '', onChange }: {
  label: string; value: string | null; fallback?: string; className?: string; onChange: (color: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = Boolean(draft) && !parseHex(draft!)
  const commit = () => {
    const color = draft === null ? null : parseHex(draft)
    if (color) onChange(color)
    setDraft(null)
  }
  return (
    <>
      <input
        type="color" value={value ?? fallback} aria-label={label}
        onChange={(e) => onChange(e.target.value)} className={`color-well h-7 w-9 rounded-md ring-1 ring-edge ${className}`}
      />
      <input
        type="text" value={draft ?? value ?? ''} placeholder="#hex" aria-label={`${label} hex code`} aria-invalid={invalid}
        spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setDraft(null)
        }}
        className={`h-7 min-w-0 flex-1 rounded-md bg-raised px-2 font-mono text-xs ${invalid ? 'text-alert' : ''}`}
      />
    </>
  )
}

export function SwatchPicker(props: {
  label: string; palette: Swatch[]; value: string; allowNone?: boolean; allowAuto?: boolean; allowCustom?: boolean; onChange: (id: string) => void
}) {
  const custom = props.allowCustom && props.value.startsWith('#') ? props.value : null
  const known = props.value === 'none' || custom !== null || props.palette.some((c) => c.id === props.value)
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
      {props.allowCustom && (
        <div className="mt-2 flex items-center gap-2 text-xs text-soft">
          Custom
          <HexField
            label={`${props.label}, custom`} value={custom} fallback={props.palette.find((c) => c.id === active)?.color}
            className={custom ? '!ring-2 !ring-text' : ''} onChange={props.onChange}
          />
        </div>
      )}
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
