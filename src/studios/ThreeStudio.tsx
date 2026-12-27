import { RotateCcw, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Choice, Button, Section } from '../components/controls'
import { EFFECTS } from '../components/effects'
import { FINISHES } from '../components/effects/solid'
import { DriverPanel } from '../components/motion/DriverPanel'
import { MotionExportBar } from '../components/motion/MotionExportBar'
import { MotionPreview } from '../components/motion/MotionPreview'
import { TimelinePanel } from '../components/motion/TimelinePanel'
import { ParamControls } from '../components/ParamControls'
import { SOLID } from '../poster/types'
import { useStudio } from '../state/StudioContext'
import { prepareSolid, solidReady } from '../three/view'
import { posterFilm } from '../utils/exportMedia'

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Dragging the picture turns the object; the wheel moves the camera. */
function Orbit() {
  const { doc: { params }, patchParams } = useStudio()
  const { yaw, pitch, distance } = params as { yaw: number; pitch: number; distance: number }
  const box = useRef<HTMLButtonElement>(null)
  const grip = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)
  const turn = (nextYaw: number, nextPitch: number) =>
    patchParams({ yaw: Math.round(wrap(nextYaw)), pitch: Math.round(clamp(nextPitch, -80, 89)) })

  const move = (e: PointerEvent) => {
    const g = grip.current
    if (!g) return
    // Dragging across the whole picture is half a turn.
    const k = 180 / box.current!.clientWidth
    turn(g.yaw + (e.clientX - g.x) * k, g.pitch + (e.clientY - g.y) * k)
  }
  const nudge = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]
    if (!step) return
    e.preventDefault()
    turn(yaw + step[0], pitch + step[1])
  }

  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      // On a small screen the wheel is needed to scroll the page.
      if (!e.ctrlKey && document.documentElement.scrollHeight > window.innerHeight + 1) return
      e.preventDefault()
      patchParams({ distance: Math.round(clamp(distance * Math.exp(clamp(e.deltaY, -100, 100) * 0.0012), 2, 14) * 100) / 100 })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [distance, patchParams])

  return (
    <button
      ref={box} type="button" aria-label="Turn the object. Drag, or use the arrow keys" title="Drag to turn, scroll to zoom"
      className="absolute inset-0 touch-pan-y !cursor-grab active:!cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        grip.current = { x: e.clientX, y: e.clientY, yaw, pitch }
      }}
      onPointerMove={move} onPointerUp={() => (grip.current = null)} onPointerCancel={() => (grip.current = null)} onKeyDown={nudge}
    />
  )
}

/** Puts the object, its text layout, colours and drivers back to how they started. */
function ResetButton() {
  const { poster, motion, resetEngine, resetTracks, patchParams, patchLayout, patchColors, setTracks } = useStudio()
  const [before, setBefore] = useState<(() => void) | null>(null)
  // Undo is offered until the object is changed again.
  const undo = poster.params[SOLID] === EFFECTS[SOLID].defaults ? before : null
  const reset = () => {
    const [params, layout, colors, tracks] = [poster.params[SOLID], poster.layout[SOLID], poster.colors[SOLID], motion.tracks[SOLID]]
    setBefore(() => () => {
      patchParams(params)
      patchLayout(layout)
      patchColors(colors)
      setTracks(SOLID, () => tracks)
      setBefore(null)
    })
    resetEngine()
    resetTracks(SOLID)
  }
  return (
    <Button className="mt-2 w-full" onClick={undo ?? reset} title={undo ? undefined : 'Object, camera, light, text layout, colour roles and animation drivers'}>
      {undo ? <><Undo2 size={16} aria-hidden /> Undo reset</> : <><RotateCcw size={16} aria-hidden /> Reset engine</>}
    </Button>
  )
}

export function ThreeStudio() {
  const { doc, asset, motion, patchParams } = useStudio()
  const [working, setWorking] = useState(false)
  const [panel, setPanel] = useState<'design' | 'motion'>('design')
  const [ready, setReady] = useState(solidReady)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (ready) return
    let gone = false
    // A pause first, so the message is on screen before the work starts.
    const timer = setTimeout(async () => {
      const found = await prepareSolid()
      if (gone) return
      setProblem(found)
      setReady(!found)
    }, 50)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [ready])
  const film = useMemo(() => posterFilm(doc, asset, motion), [doc, asset, motion])
  const positionRef = useRef(0)
  if (problem || !ready) {
    return (
      <main className="order-1 grid place-items-center p-8 text-center lg:order-none lg:col-span-2">
        <p role="status" className="max-w-xs leading-relaxed text-soft">{problem ?? 'Preparing 3D. The first time can take a few seconds.'}</p>
      </main>
    )
  }
  return (
    <>
      <main className="order-1 flex min-h-0 min-w-0 flex-col lg:order-none">
        <MotionPreview film={film} motion={motion} paused={working} positionRef={positionRef}>{!working && <Orbit />}</MotionPreview>
        <MotionExportBar film={film} positionRef={positionRef} working={working} onWorking={setWorking} />
      </main>
      <aside aria-label="3D controls" className="order-3 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-l">
        <div className="border-b border-line bg-panel p-3 lg:sticky lg:top-0 lg:z-10">
          <Choice label="Panel" value={panel} options={[{ value: 'design', label: 'Design' }, { value: 'motion', label: 'Motion' }]} onChange={setPanel} />
          <ResetButton />
        </div>
        {panel === 'design' ? (
          <>
            <Section title="Finish">
              <div className="grid grid-cols-4 gap-1">
                {FINISHES.map(({ label, set }) => <Button key={label} className="!px-1 !text-xs" onClick={() => patchParams(set)}>{label}</Button>)}
              </div>
            </Section>
            <ParamControls />
          </>
        ) : (
          <>
            <TimelinePanel />
            <DriverPanel />
          </>
        )}
      </aside>
    </>
  )
}
