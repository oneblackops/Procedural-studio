import { useEffect, useRef, useState } from 'react'

/** The largest width at which something of this shape fits its container. */
export function useFit(ratio: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return { ref, width: Math.floor(Math.min(box.w, box.h * ratio)) }
}
