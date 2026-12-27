import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { createRng, hashSeed } from '../lib/random'
import type { Solid } from './geometry'

export interface CopySettings3D {
  copies: string
  count: number
  spacing: number
  vary: number
}

const TAU = Math.PI * 2

export interface Copy {
  at: Vector3
  turn: Quaternion
  size: number
}

export const copyCount = (s: CopySettings3D) => (s.copies === 'single' ? 1 : s.count)

/** The most compact block of rows, with a full last row where possible. */
function gridFor(n: number, half: Solid['half']): [number, number] {
  let best: [number, number] = [1, n]
  let least = Infinity
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const cost = Math.max(cols * half.x, rows * half.y) * (1 + (cols * rows - n) * 0.08)
    if (cost < least - 1e-9) [best, least] = [[cols, rows], cost]
  }
  return best
}

/** Where each copy stands, in units where one full-size object is 2 long. The seed decides the irregularities. */
export function arrange(s: CopySettings3D, half: Solid['half'], seed: number): Copy[] {
  const n = copyCount(s)
  const rng = createRng(hashSeed(seed, 901))
  const wide = Math.max(half.x, half.y)
  const spots: { at: Vector3; angle: number }[] = []
  if (s.copies === 'ring') {
    const radius = Math.max(half.x * 1.15, (half.x * 1.1) / Math.sin(Math.PI / Math.max(3, n))) * s.spacing
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      spots.push({ at: new Vector3(Math.sin(a) * radius, 0, Math.cos(a) * radius), angle: a })
    }
  } else if (s.copies === 'grid') {
    const [cols, rows] = gridFor(n, half)
    for (let i = 0; i < n; i++) {
      const [c, r] = [i % cols, Math.floor(i / cols)]
      // A short last row is centred.
      const inRow = Math.min(cols, n - r * cols)
      spots.push({ at: new Vector3((c - (inRow - 1) / 2) * half.x * 2.3 * s.spacing, ((rows - 1) / 2 - r) * half.y * 2.3 * s.spacing, 0), angle: 0 })
    }
  } else if (s.copies === 'stack') {
    for (let i = 0; i < n; i++) spots.push({ at: new Vector3(0, 0, (i - (n - 1) / 2) * half.z * 3 * s.spacing), angle: 0 })
  } else if (s.copies === 'cluster') {
    const gap = wide * 1.5 * s.spacing
    const room = gap * Math.cbrt(n) * 0.85
    for (let tries = 0; spots.length < n; tries++) {
      const at = new Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1)
      if (at.lengthSq() > 1) continue
      at.multiplyScalar(room)
      // Give up on the ideal gap rather than on a copy.
      if (tries < 4000 && spots.some((x) => x.at.distanceTo(at) < gap)) continue
      spots.push({ at, angle: 0 })
    }
  } else spots.push({ at: new Vector3(), angle: 0 })

  const list = spots.map(({ at, angle }, i): Copy => {
    const roll = createRng(hashSeed(seed, 902, i))
    const lean = () => (roll() * 2 - 1) * s.vary
    const turn = new Quaternion().setFromEuler(new Euler(0, angle, 0))
    if (n > 1) turn.multiply(new Quaternion().setFromEuler(new Euler(lean() * 1.4, lean() * Math.PI, lean() * 1.4)))
    return { at, turn, size: n > 1 ? 1 + lean() * 0.4 : 1 }
  })
  // Shrink the whole arrangement to the space a single object takes.
  const reach = Math.max(...list.map((c) => c.at.length() + (n > 1 ? wide * c.size : 0)))
  const fit = n > 1 ? 1.5 / reach : 1
  return list.map((c) => ({ ...c, at: c.at.multiplyScalar(fit), size: c.size * fit }))
}

export function matrixOf(copy: Copy, spin: Quaternion | null): Matrix4 {
  const turn = spin ? copy.turn.clone().multiply(spin) : copy.turn
  return new Matrix4().compose(copy.at, turn, new Vector3(copy.size, copy.size, copy.size))
}
