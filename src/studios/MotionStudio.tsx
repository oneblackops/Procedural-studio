import { useMemo, useRef, useState } from 'react'
import { Choice } from '../components/controls'
import { DriverPanel } from '../components/motion/DriverPanel'
import { MotionExportBar } from '../components/motion/MotionExportBar'
import { MotionPreview } from '../components/motion/MotionPreview'
import { TimelinePanel } from '../components/motion/TimelinePanel'
import { ParamControls } from '../components/ParamControls'
import { useStudio } from '../state/StudioContext'
import { posterFilm } from '../utils/exportMedia'
import { EngineTabs } from './PosterStudio'

/** Animates the live brand system, so changes made in either tab show up in both. */
export function MotionStudio() {
  const { doc, asset, motion } = useStudio()
  const film = useMemo(() => posterFilm(doc, asset, motion), [doc, asset, motion])
  const positionRef = useRef(0)
  const [working, setWorking] = useState(false)
  const [panel, setPanel] = useState<'motion' | 'design'>('motion')
  return (
    <>
      <main className="order-1 flex min-h-0 min-w-0 flex-col lg:order-none">
        <EngineTabs />
        <MotionPreview film={film} motion={motion} paused={working} positionRef={positionRef} />
        <MotionExportBar film={film} positionRef={positionRef} working={working} onWorking={setWorking} />
      </main>
      <aside aria-label="Motion controls" className="order-3 border-line bg-panel lg:order-none lg:overflow-y-auto lg:border-l">
        <div className="border-b border-line p-3">
          <Choice label="Panel" value={panel} options={[{ value: 'motion', label: 'Motion' }, { value: 'design', label: 'Design' }]} onChange={setPanel} />
        </div>
        {panel === 'design' ? <ParamControls key={doc.mode} /> : (
          <>
            <TimelinePanel />
            <DriverPanel key={doc.mode} />
          </>
        )}
      </aside>
    </>
  )
}
