import { useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { StudioProvider } from './state/StudioContext'
import { MotionPlaceholder, ThreePlaceholder } from './studios/ComingNext'
import { PosterStudio } from './studios/PosterStudio'

const TABS = [
  { id: 'vector', label: 'Procedural Vector & Textures' },
  { id: 'motion', label: 'Motion & Lottie' },
  { id: 'three', label: '3D Studio' },
] as const

type TabId = (typeof TABS)[number]['id']

export default function App() {
  const [tab, setTab] = useState<TabId>('vector')
  return (
    <StudioProvider>
      <div className="flex min-h-full flex-col lg:h-full">
        <header className="flex flex-wrap items-center gap-x-8 border-b border-line bg-panel px-4">
          <h1 className="py-3 text-sm font-semibold">Procedural Studio</h1>
          <nav aria-label="Studios" className="flex">
            {TABS.map((t) => (
              <button
                key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}
                className={`-mb-px h-11 border-b-2 px-3 text-[13px] transition-colors ${
                  tab === t.id ? 'border-text font-semibold' : 'border-transparent text-soft hover:text-text'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)_288px]">
          <Sidebar />
          {tab === 'vector' && <PosterStudio />}
          {tab === 'motion' && <MotionPlaceholder />}
          {tab === 'three' && <ThreePlaceholder />}
        </div>
      </div>
    </StudioProvider>
  )
}
