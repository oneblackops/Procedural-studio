import { useMemo } from 'react'
import { CanvasHandles } from '../components/CanvasHandles'
import { EFFECTS } from '../components/effects'
import { ExportBar } from '../components/ExportBar'
import { ParamControls } from '../components/ParamControls'
import { PosterCanvas } from '../components/PosterCanvas'
import { useFit } from '../components/useFit'
import { hashSeed, MAX_SEED } from '../lib/random'
import { canvasSize, ENGINE_IDS } from '../poster/types'
import { useStudio } from '../state/StudioContext'

export function EngineTabs() {
  const { poster, setMode } = useStudio()
  return (
    <nav aria-label="Engines" className="flex shrink-0 flex-wrap gap-1 border-b border-line px-3 py-2">
      {ENGINE_IDS.map((id) => (
        <button
          key={id} type="button" aria-current={poster.mode === id ? 'true' : undefined} onClick={() => setMode(id)}
          className={`h-7 rounded-md px-2.5 text-xs whitespace-nowrap ${
            poster.mode === id ? 'bg-text font-semibold text-panel' : 'text-soft hover:bg-raised hover:text-text'
          }`}
        >
          {EFFECTS[id].label}
        </button>
      ))}
    </nav>
  )
}

export function PosterStudio({ onMotion }: { onMotion: () => void }) {
  const { doc, asset, poster, setSeed } = useStudio()
  const { w, h } = canvasSize(doc.canvas)
  const { ref, width } = useFit(w / h)
  const variations = useMemo(
    () => Array.from({ length: 6 }, (_, i) => ({ ...doc, seed: (hashSeed(doc.seed, i + 1) % MAX_SEED) + 1 })),
    [doc],
  )

  return (
    <>
      <main className="order-1 flex min-h-0 min-w-0 flex-col lg:order-none">
        <EngineTabs />
        <div className="h-[60vh] min-h-0 p-4 lg:h-auto lg:flex-1">
          <div ref={ref} className="grid h-full w-full place-items-center overflow-hidden">
            <div className="checker relative">
              <PosterCanvas doc={doc} asset={asset} width={width} label="Poster preview" />
              <CanvasHandles />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 overflow-x-auto border-t border-line px-4 py-2.5">
          <h2 className="w-16 shrink-0 text-xs text-soft">Try another seed</h2>
          {variations.map((v, i) => (
            <button
              key={i} type="button" onClick={() => setSeed(v.seed)} aria-label={`Use seed ${v.seed}`} title={`Seed ${v.seed}`}
              className="checker shrink-0 overflow-hidden rounded ring-edge hover:ring-2"
            >
              <PosterCanvas doc={v} asset={asset} width={Math.min(110, (60 * w) / h)} delay={350 + i * 40} />
            </button>
          ))}
        </div>
        <ExportBar onMotion={onMotion} />
      </main>
      <aside key={poster.mode} aria-label="Engine controls" className="order-3 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-l">
        <ParamControls />
      </aside>
    </>
  )
}
