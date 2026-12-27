import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useFonts } from '../../state/fontStore'
import type { Film } from '../../utils/exportMedia'
import { useFit } from '../useFit'
import { frameCount, loopSeconds, type MotionSettings } from './curves'

/** Plays the loop. Frames are drawn directly, without going through React. */
export function MotionPreview({ film, motion, paused, positionRef, children }: {
  film: Film; motion: MotionSettings; paused: boolean
  /** Where playback is, 0 to 1, for a parent that exports the frame on show. */
  positionRef: RefObject<number>
  /** Laid over the picture. */
  children?: ReactNode
}) {
  const { w, h } = film
  const { ref, width } = useFit(w / h)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scrubber = useRef<HTMLInputElement>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const quality = useRef(1)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const { version } = useFonts()
  const seconds = loopSeconds(motion)
  const frames = frameCount(motion)
  const running = playing && !paused

  useEffect(() => {
    if (width < 1) return
    const full = Math.min(1.5, (width * Math.min(2, window.devicePixelRatio || 1)) / w)
    let shown = -1
    const show = (scale: number) => {
      const index = Math.min(frames - 1, Math.floor(positionRef.current * frames))
      if (index === shown || !canvas.current) return
      shown = index
      const start = performance.now()
      film.draw(canvas.current, index / frames, full * scale)
      if (scrubber.current) {
        scrubber.current.value = String(positionRef.current)
        scrubber.current.style.setProperty('--fill', `${positionRef.current * 100}%`)
      }
      if (clock.current) clock.current.textContent = (positionRef.current * seconds).toFixed(2)
      return performance.now() - start
    }
    if (!running) {
      show(1)
      const input = scrubber.current
      const scrub = () => {
        positionRef.current = Math.min(0.9999, input!.valueAsNumber)
        show(1)
      }
      input?.addEventListener('input', scrub)
      return () => input?.removeEventListener('input', scrub)
    }

    let handle = 0
    let last = performance.now()
    const tick = (now: number) => {
      // A hidden tab pauses the clock, so it resumes where it left off.
      const step = Math.min(250, now - last) / 1000 / seconds
      last = now
      const next = positionRef.current + step
      if (next >= 1 && !motion.loop) {
        positionRef.current = 0.9999
        show(1)
        setPlaying(false)
        return
      }
      positionRef.current = next % 1
      const cost = show(quality.current)
      // Trade sharpness for a steady frame rate, and take it back when there is room.
      if (cost !== undefined) {
        const budget = 1000 / Math.min(30, motion.fps)
        if (cost > budget * 0.9) quality.current = Math.max(film.floor, quality.current * 0.85)
        else if (cost < budget * 0.45) quality.current = Math.min(1, quality.current * 1.05)
      }
      handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [film, motion, positionRef, width, w, seconds, frames, running, version])

  return (
    <>
      <div className="h-[60vh] min-h-0 p-4 lg:h-auto lg:flex-1">
        <div ref={ref} className="grid h-full w-full place-items-center overflow-hidden">
          <div className="relative">
            <canvas ref={canvas} role="img" aria-label="Animated preview" style={{ width, height: (width * h) / w }} className="checker block" />
            {children}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 border-t border-line px-4 py-2.5">
        <button
          type="button" aria-label={playing ? 'Pause' : 'Play'} disabled={paused}
          onClick={() => {
            if (!playing && positionRef.current > 0.999) positionRef.current = 0
            setPlaying(!playing)
          }}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-text text-panel hover:bg-white disabled:opacity-50"
        >
          {playing ? <Pause size={16} aria-hidden fill="currentColor" /> : <Play size={16} aria-hidden fill="currentColor" />}
        </button>
        <input
          ref={scrubber} type="range" className="range flex-1" min={0} max={1} step="any" defaultValue={0} aria-label="Position in the loop"
          onPointerDown={() => setPlaying(false)} onKeyDown={() => setPlaying(false)}
        />
        <span className="w-24 text-right font-mono text-xs text-soft"><span ref={clock}>0.00</span> / {seconds.toFixed(2)}s</span>
      </div>
    </>
  )
}
