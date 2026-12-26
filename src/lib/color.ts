const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

export function parseHex(input: string): string | null {
  const match = HEX.exec(input.trim())
  if (!match) return null
  let h = match[1].toLowerCase()
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  return `#${h}`
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

export const rgbToHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')

/** t = 0 gives a, t = 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const [ca, cb] = [channels(a), channels(b)]
  const [r, g, bl] = ca.map((v, i) => v + (cb[i] - v) * t)
  return rgbToHex(r, g, bl)
}

let probe: CanvasRenderingContext2D | null = null

/** Any CSS colour to hex. Returns null for fully transparent colours. */
export function cssToHex(css: string): string | null {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!probe) return '#808080'
  probe.canvas.width = probe.canvas.height = 1
  probe.fillStyle = css
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
  return a === 0 ? null : rgbToHex(r, g, b)
}

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export function multiplyHex(a: string, b: string): string {
  const [ca, cb] = [channels(a), channels(b)]
  const [r, g, bl] = ca.map((v, i) => (v * cb[i]) / 255)
  return rgbToHex(r, g, bl)
}

export const hexChannels = (hex: string) => channels(hex) as [number, number, number]
