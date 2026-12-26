import { Download } from 'lucide-react'
import { useState } from 'react'
import { exportImage, exportSvg } from '../poster/export'
import { ASPECTS } from '../poster/types'
import { useStudio } from '../state/StudioContext'
import { Button } from './controls'
import { EFFECTS } from './effects'

export function ExportBar() {
  const { doc, asset, busy } = useStudio()
  const [scale, setScale] = useState(1)
  const [quality, setQuality] = useState(90)
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null)
  const [working, setWorking] = useState(false)
  const { w, h } = ASPECTS[doc.aspect]
  const canSvg = EFFECTS[doc.mode].vector
  const name = `${EFFECTS[doc.mode].label.toLowerCase().replace(/[^a-z]+/g, '-')}-${doc.aspect}-${doc.seed}`

  const run = async (label: string, job: () => void | Promise<void>) => {
    setWorking(true)
    setStatus({ text: `Exporting ${label}…` })
    // Let the message paint before a large render blocks the page.
    await new Promise((resolve) => setTimeout(resolve, 40))
    try {
      await job()
      setStatus({ text: `${label} saved to your downloads` })
    } catch {
      setStatus({ text: `${label} export failed. Try a smaller size.`, bad: true })
    }
    setWorking(false)
  }
  const disabled = working || busy

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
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
      <span role="status" className={`mr-auto ml-2 text-xs ${status?.bad ? 'text-alert' : 'text-soft'}`}>{status?.text}</span>
      <label className="flex items-center gap-2 text-xs text-soft">
        JPEG quality
        <input
          type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(e.target.valueAsNumber)}
          className="range !w-20" style={{ '--fill': `${((quality - 40) / 60) * 100}%` } as React.CSSProperties}
        />
        <span className="w-6 font-mono">{quality}</span>
      </label>
      <Button disabled={disabled} onClick={() => run('JPEG', () => exportImage(doc, asset, name, scale, 'jpeg', quality / 100))}>
        <Download size={16} aria-hidden /> JPEG
      </Button>
      <Button
        disabled={disabled || !canSvg} title={canSvg ? undefined : 'This mode is painted pixel by pixel, so it has no SVG version'}
        onClick={() => run('SVG', () => exportSvg(doc, asset, name))}
      >
        <Download size={16} aria-hidden /> SVG
      </Button>
      <Button primary disabled={disabled} onClick={() => run('PNG', () => exportImage(doc, asset, name, scale, 'png', 1))}>
        <Download size={16} aria-hidden /> PNG
      </Button>
    </div>
  )
}
