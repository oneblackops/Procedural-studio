import { Check, Clapperboard } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CompositionControls } from '../components/CompositionControls'
import { Button } from '../components/controls'
import { EFFECTS, MODE_IDS } from '../components/effects'
import { ExportBar } from '../components/ExportBar'
import { ParamControls } from '../components/ParamControls'
import { PosterCanvas } from '../components/PosterCanvas'
import { hashSeed, MAX_SEED } from '../lib/random'
import { ASPECTS, type AspectId } from '../poster/types'
import { useStudio } from '../state/StudioContext'

/** The largest width at which the poster fits its container. */
function useFit(ratio: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return { ref, width: Math.floor(Math.min(box.w, box.h * ratio)) }
}

function Toolbar() {
  const { poster, setAspect, setGrain, sendToMotion, handoff, doc } = useStudio()
  const sent = handoff?.doc === doc
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-4 py-2">
      <div role="group" aria-label="Aspect ratio" className="flex gap-1">
        {(Object.keys(ASPECTS) as AspectId[]).map((id) => {
          const { w, h, label, name } = ASPECTS[id]
          const on = poster.aspect === id
          return (
            <button
              key={id} type="button" aria-pressed={on} title={`${name}, ${w} × ${h}`} onClick={() => setAspect(id)}
              className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs ${on ? 'bg-text font-semibold text-panel' : 'bg-raised text-soft hover:bg-hover hover:text-text'}`}
            >
              <span aria-hidden className="rounded-[1px] border-[1.5px] border-current" style={{ height: 13 * Math.min(1, h / w), width: 13 * Math.min(1, w / h) }} />
              {label}
            </button>
          )
        })}
      </div>
      <label className="flex items-center gap-2 text-xs text-soft">
        Film grain
        <input
          type="range" min={0} max={1} step={0.01} value={poster.grain} onChange={(e) => setGrain(e.target.valueAsNumber)}
          className="range !w-24" style={{ '--fill': `${poster.grain * 100}%` } as React.CSSProperties}
        />
        <span className="w-7 font-mono">{Math.round(poster.grain * 100)}</span>
      </label>
      <Button className="ml-auto" onClick={sendToMotion}>
        {sent ? <Check size={16} aria-hidden /> : <Clapperboard size={16} aria-hidden />}
        <span aria-live="polite">{sent ? 'Sent to Motion Studio' : 'Send to Motion Studio'}</span>
      </Button>
    </div>
  )
}

export function PosterStudio() {
  const { doc, asset, poster, setMode, setSeed } = useStudio()
  const { w, h } = ASPECTS[doc.aspect]
  const { ref, width } = useFit(w / h)
  const variations = useMemo(
    () => Array.from({ length: 6 }, (_, i) => {
      const seed = (hashSeed(doc.seed, i + 1) % MAX_SEED) + 1
      return { ...doc, seed }
    }),
    [doc],
  )

  return (
    <>
      <main className="order-1 flex min-h-0 min-w-0 flex-col lg:order-none">
        <nav aria-label="Effect modes" className="flex shrink-0 overflow-x-auto border-b border-line px-2">
          {MODE_IDS.map((id) => (
            <button
              key={id} type="button" aria-current={poster.mode === id ? 'true' : undefined} onClick={() => setMode(id)}
              className={`-mb-px h-10 shrink-0 border-b-2 px-2.5 text-xs whitespace-nowrap ${
                poster.mode === id ? 'border-text font-semibold' : 'border-transparent text-soft hover:text-text'
              }`}
            >
              {EFFECTS[id].label}
            </button>
          ))}
        </nav>
        <Toolbar />
        <div className="h-[60vh] min-h-0 p-4 lg:h-auto lg:flex-1">
          <div ref={ref} className="grid h-full w-full place-items-center overflow-hidden">
            <div className="checker"><PosterCanvas doc={doc} asset={asset} width={width} label="Poster preview" /></div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 overflow-x-auto border-t border-line px-4 py-2.5">
          <h2 className="w-16 shrink-0 text-xs text-soft">Try another seed</h2>
          {variations.map((v, i) => (
            <button
              key={i} type="button" onClick={() => setSeed(v.seed)} aria-label={`Use seed ${v.seed}`} title={`Seed ${v.seed}`}
              className="checker shrink-0 overflow-hidden rounded ring-edge hover:ring-2"
            >
              <PosterCanvas doc={v} asset={asset} width={(64 * w) / h} delay={350 + i * 40} />
            </button>
          ))}
        </div>
        <ExportBar />
      </main>
      <aside key={poster.mode} aria-label="Poster controls" className="order-3 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-l">
        <ParamControls />
        <CompositionControls />
      </aside>
    </>
  )
}
