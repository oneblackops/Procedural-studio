import { useState } from 'react'
import { Choice, Section, Slider, Toggle } from '../components/controls'
import { FPS } from '../components/motion/curves'
import { DriverPanel } from '../components/motion/DriverPanel'
import { MotionExportBar } from '../components/motion/MotionExportBar'
import { MotionPreview } from '../components/motion/MotionPreview'
import { ParamControls } from '../components/ParamControls'
import { useStudio } from '../state/StudioContext'
import { EngineTabs } from './PosterStudio'

/** Animates the live brand system, so changes made in either tab show up in both. */
export function MotionStudio() {
  const { doc, asset, motion, patchMotion } = useStudio()
  const [working, setWorking] = useState(false)
  const [panel, setPanel] = useState<'motion' | 'design'>('motion')
  return (
    <>
      <main className="order-1 flex min-h-0 min-w-0 flex-col lg:order-none">
        <EngineTabs />
        <MotionPreview doc={doc} asset={asset} motion={motion} paused={working} />
        <MotionExportBar working={working} onWorking={setWorking} />
      </main>
      <aside aria-label="Motion controls" className="order-3 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-l">
        <div className="border-b border-line p-3">
          <Choice label="Panel" value={panel} options={[{ value: 'motion', label: 'Motion' }, { value: 'design', label: 'Design' }]} onChange={setPanel} />
        </div>
        {panel === 'design' ? <ParamControls key={doc.mode} /> : (
          <>
            <Section title="Timeline">
              <Slider label="Duration" unit="s" value={motion.duration} min={1} max={10} step={0.5} defaultValue={4} onChange={(duration) => patchMotion({ duration })} />
              <div>
                <div className="mb-1.5 text-soft">Frames per second</div>
                <Choice label="Frames per second" value={String(motion.fps)} options={FPS.map((n) => ({ value: String(n), label: String(n) }))} onChange={(fps) => patchMotion({ fps: Number(fps) })} />
              </div>
              <Slider label="Speed" unit="×" value={motion.speed} min={0.25} max={4} step={0.25} defaultValue={1} onChange={(speed) => patchMotion({ speed })} />
              <Slider label="Motion intensity" value={motion.intensity} min={0} max={2} step={0.05} defaultValue={1} onChange={(intensity) => patchMotion({ intensity })} />
              <Toggle label="Loop" checked={motion.loop} onChange={(loop) => patchMotion({ loop })} />
            </Section>
            <DriverPanel key={doc.mode} />
          </>
        )}
      </aside>
    </>
  )
}
