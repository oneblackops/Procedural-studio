import { Download, X } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { fxOn } from '../../poster/fx'
import { SOLID } from '../../poster/types'
import { useStudio } from '../../state/StudioContext'
import { exportAnimatedSvg, exportGif, exportLottie, exportVideo, saveCanvas, type Film, type MotionJob } from '../../utils/exportMedia'
import { Button } from '../controls'
import { EFFECTS } from '../effects'
import { frameCount } from './curves'
import { exportName } from '../ExportBar'

const SIZES = [540, 720, 1080]
/** Snapshots and turntables of the 3D object can go up to 4K. */
const SOLID_SIZES = [...SIZES, 2160]

export function MotionExportBar({ film, positionRef, working, onWorking }: {
  film: Film; positionRef: RefObject<number>; working: boolean; onWorking: (on: boolean) => void
}) {
  const { doc, asset, busy, motion } = useStudio()
  const [size, setSize] = useState(720)
  const [status, setStatus] = useState<{ text: string; share?: number; bad?: boolean } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const { w, h } = film
  const solid = doc.mode === SOLID
  const k = size / Math.min(w, h)
  const { vector, lottie, label } = EFFECTS[doc.mode]
  const still = motion.intensity === 0 || motion.tracks[doc.mode].length === 0

  const run = async (what: string, job: (j: MotionJob) => Promise<string | void>, note = '') => {
    const control = new AbortController()
    abort.current = control
    onWorking(true)
    setStatus({ text: `${what}: starting`, share: 0 })
    try {
      const saved = await job({
        film, motion, size, name: exportName(label, doc.canvas.aspect, doc.seed), signal: control.signal,
        progress: (share, note = 'Drawing frames') => setStatus({ text: `${what}: ${note.toLowerCase()}`, share }),
      })
      const other = saved && saved !== what.toLowerCase()
      setStatus({ text: other ? `Saved as ${saved === 'webm' ? 'WebM' : 'MP4'}, because this browser cannot make ${what}` : `${what} saved to your downloads${note}` })
    } catch (e) {
      if (control.signal.aborted) setStatus({ text: `${what} cancelled` })
      else setStatus({ text: `${what} export failed. ${e instanceof Error ? e.message : 'Try a smaller size.'}`, bad: true })
    }
    onWorking(false)
  }
  const snapshot = async (job: MotionJob) => {
    const canvas = document.createElement('canvas')
    const frames = frameCount(motion)
    film.draw(canvas, Math.min(frames - 1, Math.floor(positionRef.current * frames)) / frames, k)
    await saveCanvas(canvas, job.name, 1)
  }
  const disabled = working || busy
  const flat = !solid && vector && fxOn(doc.fx)
  const without = flat ? ' without Post-FX. Use MP4 or GIF to keep it' : ''
  const noVector = 'This engine is painted pixel by pixel, so it has no vector version'

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
      <div role="group" aria-label="Export size" className="flex gap-1">
        {(solid ? SOLID_SIZES : SIZES).map((n) => (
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
        {solid && (
          <>
            <Button primary disabled={disabled} title="The frame on show, at the chosen size" onClick={() => run('PNG', snapshot)}>
              <Download size={16} aria-hidden /> PNG
            </Button>
            <Button disabled={disabled} onClick={() => run('WebM', (j) => exportVideo(j, 'webm'))}><Download size={16} aria-hidden /> WebM</Button>
          </>
        )}
        <Button primary={!solid} disabled={disabled} onClick={() => run('MP4', (j) => exportVideo(j))}><Download size={16} aria-hidden /> MP4</Button>
        <Button disabled={disabled || size > 1080} title={size > 1080 ? 'GIF goes up to 1080p' : undefined} onClick={() => run('GIF', exportGif)}><Download size={16} aria-hidden /> GIF</Button>
        {!solid && (
          <>
            <Button disabled={disabled || !vector} title={!vector ? noVector : flat ? 'Saved without Post-FX, which works on pixels' : undefined} onClick={() => run('Animated SVG', (j) => exportAnimatedSvg(j, doc, asset), without)}>
              <Download size={16} aria-hidden /> Animated SVG
            </Button>
            <Button
              disabled={disabled || !vector || lottie === false} onClick={() => run('Lottie', (j) => exportLottie(j, doc, asset), without)}
              title={!vector ? noVector : lottie === false ? 'Thousands of letters would make a Lottie file too large to play' : 'Grain, vignette and Post-FX are left out: Lottie has no equivalent'}
            >
              <Download size={16} aria-hidden /> Lottie JSON
            </Button>
          </>
        )}
      </div>
      {(status || still || flat) && (
        <div className="flex w-full items-center gap-3">
          {status?.share !== undefined && (
            <div role="progressbar" aria-label="Export progress" aria-valuenow={Math.round(status.share * 100)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
              <div className="h-full bg-text" style={{ width: `${status.share * 100}%` }} />
            </div>
          )}
          <span role="status" className={`text-xs ${status?.bad ? 'text-alert' : 'text-soft'}`}>
            {status ? `${status.text}${status.share !== undefined ? ` ${Math.round(status.share * 100)}%` : ''}` : still ? 'Nothing is animated yet, so exports will be still.' : 'Post-FX is on: MP4 and GIF include it, animated SVG and Lottie do not.'}
          </span>
          {working && <Button onClick={() => abort.current?.abort()}><X size={16} aria-hidden /> Cancel</Button>}
        </div>
      )}
    </div>
  )
}
