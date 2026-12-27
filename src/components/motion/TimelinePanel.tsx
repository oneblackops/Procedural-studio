import { useStudio } from '../../state/StudioContext'
import { Choice, Section, Slider, Toggle } from '../controls'
import { FPS } from './curves'

export function TimelinePanel() {
  const { motion, patchMotion } = useStudio()
  return (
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
  )
}
