import type { Asset } from '../lib/types'
import { posterPal, renderToCanvas, renderToSvg } from './render'
import type { PosterDoc } from './types'

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function exportImage(
  doc: PosterDoc, asset: Asset | null, name: string, scale: number, type: 'png' | 'jpeg', quality: number,
) {
  const canvas = document.createElement('canvas')
  renderToCanvas(canvas, doc, asset, scale)
  if (type === 'jpeg') {
    // JPEG has no transparency, so clear areas get the paper colour.
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = posterPal(doc).ground
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${type}`, quality))
  if (!blob) throw new Error('The browser could not create an image this large.')
  download(blob, `${name}${scale > 1 ? `@${scale}x` : ''}.${type === 'jpeg' ? 'jpg' : 'png'}`)
}

export function exportSvg(doc: PosterDoc, asset: Asset | null, name: string) {
  download(new Blob([renderToSvg(doc, asset)], { type: 'image/svg+xml' }), `${name}.svg`)
}
