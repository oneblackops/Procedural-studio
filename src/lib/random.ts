/** Mixes integers into a well-spread 31-bit seed. Never 0: rough.js treats 0 as "unseeded". */
export function hashSeed(...parts: number[]): number {
  let h = 0x811c9dc5
  for (const part of parts) {
    h = Math.imul(h ^ (part | 0), 0x01000193)
    h ^= h >>> 15
    h = Math.imul(h, 0x85ebca6b)
    h ^= h >>> 13
  }
  return (h & 0x7fffffff) || 1
}

/** mulberry32, returns values in [0, 1). */
export function createRng(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const lattice = (x: number, y: number, seed: number) => (hashSeed(x, y, seed) / 0x7fffffff) * 2 - 1
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Smooth 2D value noise in [-1, 1]. */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const u = fade(x - xi)
  const v = fade(y - yi)
  const top = lattice(xi, yi, seed) * (1 - u) + lattice(xi + 1, yi, seed) * u
  const bottom = lattice(xi, yi + 1, seed) * (1 - u) + lattice(xi + 1, yi + 1, seed) * u
  return top * (1 - v) + bottom * v
}

export const MAX_SEED = 999999
export const randomSeed = () => Math.floor(Math.random() * MAX_SEED) + 1

export type Noise = (x: number, y: number) => number

/** Table-based value noise in [-1, 1]. Much faster than noise2, for per-pixel work. */
export function createNoise(seed: number): Noise {
  const rng = createRng(seed)
  const values = Float32Array.from({ length: 256 }, () => rng() * 2 - 1)
  const perm = new Uint8Array(512)
  const order = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255]
  return (x, y) => {
    const xf = Math.floor(x)
    const yf = Math.floor(y)
    let u = x - xf
    let v = y - yf
    u = u * u * (3 - 2 * u)
    v = v * v * (3 - 2 * v)
    const xi = xf & 255
    const yi = yf & 255
    const a = perm[xi] + yi
    const b = perm[(xi + 1) & 255] + yi
    const p = values[perm[a]]
    const q = values[perm[b]]
    const r = values[perm[a + 1]]
    const s = values[perm[b + 1]]
    const top = p + (q - p) * u
    return top + (r + (s - r) * u - top) * v
  }
}

/** Layered noise, roughly in [-1, 1]. */
export function fbm(noise: Noise, x: number, y: number, octaves: number): number {
  let sum = 0
  let amp = 0.5
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * amp
    x = x * 2.03 + 17.1
    y = y * 2.03 + 9.7
    amp *= 0.5
  }
  return sum * 1.6
}

export function shuffled<T>(items: T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
