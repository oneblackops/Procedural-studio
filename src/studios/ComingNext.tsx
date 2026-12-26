import { useEffect, useState } from 'react'
import { EFFECTS } from '../components/effects'
import { PosterCanvas } from '../components/PosterCanvas'
import { importAsset } from '../lib/importAsset'
import type { Asset } from '../lib/types'
import { ASPECTS } from '../poster/types'
import { useStudio } from '../state/StudioContext'

/** Placeholder for Motion. Draws the handoff from its own data, not the open poster. */
export function MotionPlaceholder() {
  const { handoff } = useStudio()
  const [asset, setAsset] = useState<Asset | null>(null)
  useEffect(() => {
    if (!handoff) return
    let stale = false
    importAsset(handoff.source, handoff.importOptions).then((a) => !stale && setAsset(a), () => {})
    return () => { stale = true }
  }, [handoff])

  return (
    <main className="order-1 grid place-items-center overflow-y-auto p-8 text-center lg:order-none lg:col-span-2">
      <div className="flex max-w-sm flex-col items-center">
        {handoff && <PosterCanvas doc={handoff.doc} asset={asset} width={handoff.doc.aspect === 'landscape' ? 320 : 200} label="Poster waiting to be animated" />}
        <h2 className="mt-5 text-base font-semibold">Motion & Lottie is not built yet</h2>
        <p className="mt-2 leading-relaxed text-soft">
          {handoff
            ? `Your ${EFFECTS[handoff.doc.mode].label} poster (${ASPECTS[handoff.doc.aspect].label}, seed ${handoff.doc.seed}) is saved here, ready to animate.`
            : 'Posters you send from Procedural Vector & Textures will wait here.'}
        </p>
      </div>
    </main>
  )
}

export function ThreePlaceholder() {
  return (
    <main className="order-1 grid place-items-center p-8 text-center lg:order-none lg:col-span-2">
      <div className="max-w-xs">
        <h2 className="text-base font-semibold">3D Studio is not built yet</h2>
        <p className="mt-2 leading-relaxed text-soft">It will use the same artwork, palette and seed from the sidebar.</p>
      </div>
    </main>
  )
}
