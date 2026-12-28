import { Clapperboard, Download } from 'lucide-react'
import { useState } from 'react'
import { fxOn } from '../poster/fx'
import { canvasSize } from '../poster/types'
import { useStudio } from '../state/StudioContext'
import { download, exportImage, exportSvg } from '../utils/exportMedia'
import { presetText } from '../utils/presetIO'
import { Button } from './controls'
import { EFFECTS } from './effects'

export const exportName = (label: string, aspect: string, seed: number) => `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${aspect}-${seed}`

export function ExportBar({ onMotion }: { onMotion: () => void }) {
  const { doc, asset, busy, system } = useStudio()
  const [scale, setScale] = useState(1)
  const [quality, setQuality] = useState(90)
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null)
  const [working, setWorking] = useState(false)
  const { w, h } = canvasSize(doc.canvas)
  const { vector, label } = EFFECTS[doc.mode]
  const name = exportName(label, doc.canvas.aspect, doc.seed)

  const run = async (what: string, job: () => void | Promise<void>, note = '') => {
    setWorking(true)
    setStatus({ text: `Exporting ${what}…` })
    // Let the message paint before a large render blocks the page.
    await new Promise((resolve) => setTimeout(resolve, 40))
    try {
      await job()
      setStatus({ text: `${what} saved to your downloads${note}` })
    } catch {
      setStatus({ text: `${what} export failed. Try a smaller size.`, bad: true })
    }
    setWorking(false)
  }
  const disabled = working || busy
  const flat = vector && fxOn(doc.fx)

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-line px-4 py-2.5">
      <div role="group" aria-label="Export size" className="flex gap-1">
        {[1, 2, 3].map((n) => (
          <button
            key={n} type="button" aria-pressed={scale === n} onClick={() => setScale(n)}
            className={`h-8 w-9 rounded-md text-xs ${scale === n ? 'bg-text font-semibold text-panel' : 'bg-raised text-soft hover:bg-hover hover:text-text'}`}
          >
            {n}x
          </button>
        ))}
      </div>
      <span className="font-mono text-xs text-soft">{w * scale} × {h * scale}</span>
      <Button primary disabled={disabled} onClick={() => run('PNG', () => exportImage(doc, asset, name, scale, 'png', 1))}>
        <Download size={16} aria-hidden /> PNG
      </Button>
      <Button disabled={disabled} onClick={() => run('JPEG', () => exportImage(doc, asset, name, scale, 'jpeg', quality / 100))}>
        JPEG
      </Button>
      <label className="flex items-center gap-2 text-xs text-soft">
        Quality
        <input
          type="range" min={40} max={100} value={quality} aria-label="JPEG quality" onChange={(e) => setQuality(e.target.valueAsNumber)}
          className="range !w-16" style={{ '--fill': `${((quality - 40) / 60) * 100}%` } as React.CSSProperties}
        />
        <span className="w-6 font-mono">{quality}</span>
      </label>
      <Button
        disabled={disabled || !vector} title={vector ? (flat ? 'Saved without Post-FX, which works on pixels' : undefined) : 'This engine is painted pixel by pixel, so it has no SVG version'}
        onClick={() => run('SVG', () => exportSvg(doc, asset, name), flat ? ' without Post-FX. Use PNG or JPEG to keep it' : '')}
      >
        SVG
      </Button>
      <Button disabled={disabled} onClick={() => run('Preset', () => download(presetText(system), `brand-system-${name}.json`, 'application/json'))}>
        Preset JSON
      </Button>
      <Button className="ml-auto" onClick={onMotion}>
        <Clapperboard size={16} aria-hidden /> Send to Motion Studio
      </Button>
      <span role="status" className={`w-full text-xs empty:hidden ${status?.bad ? 'text-alert' : 'text-soft'}`}>{status?.text ?? (flat && 'Post-FX is on: PNG and JPEG include it, SVG stays a clean vector without it.')}</span>
    </div>
  )
}
