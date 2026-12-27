import { Download, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { canvasSize } from '../../poster/types'
import { useStudio } from '../../state/StudioContext'
import { exportAnimatedSvg, exportGif, exportLottie, exportVideo, type MotionJob } from '../../utils/exportMedia'
import { Button } from '../controls'
import { EFFECTS } from '../effects'
import { exportName } from '../ExportBar'

const SIZES = [540, 720, 1080]

export function MotionExportBar({ working, onWorking }: { working: boolean; onWorking: (on: boolean) => void }) {
  const { doc, asset, busy, motion } = useStudio()
  const [size, setSize] = useState(720)
  const [status, setStatus] = useState<{ text: string; share?: number; bad?: boolean } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const { w, h } = canvasSize(doc.canvas)
  const k = size / Math.min(w, h)
  const { vector, lottie, label } = EFFECTS[doc.mode]
  const still = motion.intensity === 0 || motion.tracks[doc.mode].length === 0

  const run = async (what: string, job: (j: MotionJob) => Promise<string | void>) => {
    const control = new AbortController()
    abort.current = control
    onWorking(true)
    setStatus({ text: `${what}: starting`, share: 0 })
    try {
      const saved = await job({
        doc, asset, motion, size, name: exportName(label, doc.canvas.aspect, doc.seed), signal: control.signal,
        progress: (share, note = 'Drawing frames') => setStatus({ text: `${what}: ${note.toLowerCase()}`, share }),
      })
      setStatus({ text: saved === 'webm' ? 'Saved as WebM, because this browser cannot make MP4' : `${what} saved to your downloads` })
    } catch (e) {
      if (control.signal.aborted) setStatus({ text: `${what} cancelled` })
      else setStatus({ text: `${what} export failed. ${e instanceof Error ? e.message : 'Try a smaller size.'}`, bad: true })
    }
    onWorking(false)
  }
  const disabled = working || busy
  const noVector = 'This engine is painted pixel by pixel, so it has no vector version'

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
      <div role="group" aria-label="GIF and video size" className="flex gap-1">
        {SIZES.map((n) => (
          <button
            key={n} type="button" aria-pressed={size === n} onClick={() => setSize(n)}
            className={`h-8 rounded-md px-2.5 text-xs ${size === n ? 'bg-text font-semibold text-panel' : 'bg-raised text-soft hover:bg-hover hover:text-text'}`}
          >
            {n}p
          </button>
        ))}
      </div>
      <span className="font-mono text-xs text-soft">{Math.round(w * k)} × {Math.round(h * k)}</span>
      <div className="ml-auto flex flex-wrap gap-2">
        <Button primary disabled={disabled} onClick={() => run('MP4', exportVideo)}><Download size={16} aria-hidden /> MP4</Button>
        <Button disabled={disabled} onClick={() => run('GIF', exportGif)}><Download size={16} aria-hidden /> GIF</Button>
        <Button disabled={disabled || !vector} title={vector ? undefined : noVector} onClick={() => run('Animated SVG', exportAnimatedSvg)}>
          <Download size={16} aria-hidden /> Animated SVG
        </Button>
        <Button
          disabled={disabled || !vector || lottie === false} onClick={() => run('Lottie', exportLottie)}
          title={!vector ? noVector : lottie === false ? 'Thousands of letters would make a Lottie file too large to play' : 'Grain and vignette are left out: Lottie has no equivalent'}
        >
          <Download size={16} aria-hidden /> Lottie JSON
        </Button>
      </div>
      {(status || still) && (
        <div className="flex w-full items-center gap-3">
          {status?.share !== undefined && (
            <div role="progressbar" aria-label="Export progress" aria-valuenow={Math.round(status.share * 100)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
              <div className="h-full bg-text" style={{ width: `${status.share * 100}%` }} />
            </div>
          )}
          <span role="status" className={`text-xs ${status?.bad ? 'text-alert' : 'text-soft'}`}>
            {status ? `${status.text}${status.share !== undefined ? ` ${Math.round(status.share * 100)}%` : ''}` : 'Nothing is animated yet, so exports will be still.'}
          </span>
          {working && <Button onClick={() => abort.current?.abort()}><X size={16} aria-hidden /> Cancel</Button>}
        </div>
      )}
    </div>
  )
}
