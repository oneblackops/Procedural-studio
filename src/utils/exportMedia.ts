import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import { ArrayBufferTarget as Mp4Target, Muxer as Mp4Muxer } from 'mp4-muxer'
import { ArrayBufferTarget as WebmTarget, Muxer as WebmMuxer } from 'webm-muxer'
import { applyMotion, frameCount, loopSeconds, type MotionSettings } from '../components/motion/curves'
import { animatedSvg, lottieJson } from '../components/motion/vectorMotion'
import type { Asset } from '../lib/types'
import { posterPal, renderToCanvas, renderToSvg } from '../poster/render'
import { canvasSize, SOLID, type PosterDoc } from '../poster/types'

export function download(data: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Formats without transparency get the paper colour in clear areas. */
function flatten(canvas: HTMLCanvasElement, doc: PosterDoc) {
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = posterPal(doc).ground
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.globalCompositeOperation = 'source-over'
}

export async function exportImage(
  doc: PosterDoc, asset: Asset | null, name: string, scale: number, type: 'png' | 'jpeg', quality: number,
) {
  const canvas = document.createElement('canvas')
  renderToCanvas(canvas, doc, asset, scale)
  if (type === 'jpeg') flatten(canvas, doc)
  await saveCanvas(canvas, name, scale, type, quality)
}

export async function saveCanvas(canvas: HTMLCanvasElement, name: string, scale: number, type: 'png' | 'jpeg' = 'png', quality = 1) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${type}`, quality))
  if (!blob) throw new Error('The browser could not create an image this large.')
  download(blob, `${name}${scale > 1 ? `@${scale}x` : ''}.${type === 'jpeg' ? 'jpg' : 'png'}`, blob.type)
}

export function exportSvg(doc: PosterDoc, asset: Asset | null, name: string) {
  download(renderToSvg(doc, asset), `${name}.svg`, 'image/svg+xml')
}

/* ---------- motion ---------- */

/** Something that can be drawn at any moment of its loop, 0 to 1. */
export interface Film {
  w: number
  h: number
  /** How far a slow preview may drop in sharpness, as a share of full size. */
  floor: number
  /** `solid` fills clear areas, for formats without transparency. */
  draw(canvas: HTMLCanvasElement, t: number, scale: number, solid?: boolean): void
}

export function posterFilm(doc: PosterDoc, asset: Asset | null, motion: MotionSettings): Film {
  return {
    ...canvasSize(doc.canvas),
    // Fewer pixels hardly speed up the 3D view, and would make dither dots grow, so those stay sharp.
    floor: doc.mode === SOLID || doc.fx.screen ? 0.75 : 0.25,
    draw(canvas, t, scale, solid) {
      const frame = applyMotion(doc, motion, t)
      renderToCanvas(canvas, frame, asset, scale)
      if (solid) flatten(canvas, frame)
    },
  }
}

export interface MotionJob {
  film: Film
  motion: MotionSettings
  name: string
  /** Pixels on the shorter side, for GIF and video. */
  size: number
  signal: AbortSignal
  progress(share: number, note?: string): void
}

export type VideoKind = 'mp4' | 'webm'

/** Lets the page repaint and the Cancel button work between frames. */
async function breathe(signal: AbortSignal) {
  await new Promise<void>((resolve) => {
    // Timers are slowed in background tabs; messages are not.
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(0)
  })
  signal.throwIfAborted()
}

function frameMaker({ film, size }: MotionJob, even: boolean) {
  const { w, h } = film
  const k = size / Math.min(w, h)
  // Video codecs need even dimensions.
  const fit = (n: number) => (even ? Math.max(2, Math.round((n * k) / 2) * 2) : Math.max(1, Math.round(n * k)))
  const canvas = document.createElement('canvas')
  canvas.width = fit(w)
  canvas.height = fit(h)
  const ctx = canvas.getContext('2d', { willReadFrequently: !even })!
  const layer = document.createElement('canvas')
  return {
    canvas, ctx,
    draw(t: number) {
      film.draw(layer, t, k, true)
      ctx.drawImage(layer, 0, 0, canvas.width, canvas.height)
    },
  }
}

/** Squared colour distance the eye does not catch in motion. Skipping it saves most of a GIF's size. */
const SAME_COLOR = 150
const CLEAR = 255

/** One palette for the whole loop, so still areas map to the same colours in every frame. */
async function loopPalette(job: MotionJob, { canvas, ctx, draw }: ReturnType<typeof frameMaker>) {
  const looks = 6
  const pixels = new Uint32Array(Math.ceil((canvas.width * canvas.height) / 5) * looks)
  let n = 0
  for (let i = 0; i < looks; i++) {
    draw(i / looks)
    const all = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer)
    for (let p = i % 5; p < all.length; p += 5) pixels[n++] = all[p]
    await breathe(job.signal)
  }
  return quantize(new Uint8Array(pixels.buffer, 0, n * 4), CLEAR)
}

export async function exportGif(job: MotionJob) {
  const { motion, signal } = job
  // GIF timing is in hundredths of a second, and players slow anything under two.
  const fps = Math.min(50, motion.fps)
  const frames = frameCount(motion, fps)
  const maker = frameMaker(job, false)
  const { canvas, ctx, draw } = maker
  const colors = await loopPalette(job, maker)
  // Which palette entries look alike, looked up per pixel below.
  const alike = colors.map((a) => colors.map((b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 <= SAME_COLOR))
  const palette = [...colors, ...Array.from({ length: 256 - colors.length }, () => [0, 0, 0])]
  let shown: Uint8Array | null = null
  const gif = GIFEncoder()
  for (let i = 0; i < frames; i++) {
    draw(i / frames)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const pixels = applyPalette(data, colors)
    if (!shown) shown = pixels.slice()
    else {
      // Only pixels that changed are stored; the rest let the previous frame show through.
      for (let p = 0; p < pixels.length; p++) {
        if (alike[shown[p]][pixels[p]]) pixels[p] = CLEAR
        else shown[p] = pixels[p]
      }
    }
    // Rounding each frame against the running total keeps the loop length exact.
    const centis = Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)
    gif.writeFrame(pixels, canvas.width, canvas.height, {
      palette: i ? undefined : palette, delay: centis * 10, repeat: motion.loop ? 0 : -1, transparent: i > 0, transparentIndex: CLEAR, dispose: 1,
    })
    job.progress((i + 1) / frames)
    await breathe(signal)
  }
  gif.finish()
  download(gif.bytes(), `${job.name}.gif`, 'image/gif')
}

const CODECS: Record<VideoKind, string[]> = {
  mp4: ['avc1.640033', 'avc1.64002a', 'avc1.4d0033', 'avc1.4d002a', 'avc1.420033', 'avc1.42002a'],
  webm: ['vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.31.08', 'vp8'],
}

async function encoderFor(kind: VideoKind, width: number, height: number, framerate: number): Promise<VideoEncoderConfig | null> {
  if (!('VideoEncoder' in window)) return null
  // Grain is hard to compress, so allow plenty of data per pixel.
  const bitrate = Math.round(Math.min(40e6, Math.max(4e6, width * height * framerate * 0.22)))
  for (const codec of CODECS[kind]) {
    const config: VideoEncoderConfig = { codec, width, height, framerate, bitrate, latencyMode: 'quality', ...(kind === 'mp4' && { avc: { format: 'avc' } }) }
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config
    } catch {
      // Unknown codec string in this browser.
    }
  }
  return null
}

function muxerFor(kind: VideoKind, codec: string, width: number, height: number, frameRate: number) {
  if (kind === 'mp4') {
    return new Mp4Muxer({ target: new Mp4Target(), fastStart: 'in-memory', video: { codec: 'avc', width, height, frameRate } })
  }
  return new WebmMuxer({ target: new WebmTarget(), video: { codec: codec === 'vp8' ? 'V_VP8' : 'V_VP9', width, height, frameRate } })
}

/** Returns the format that was saved, which is the other one when the browser cannot make the one asked for. */
export async function exportVideo(job: MotionJob, kind: VideoKind = 'mp4'): Promise<VideoKind> {
  const { motion, signal } = job
  const { fps } = motion
  const frames = frameCount(motion)
  const maker = frameMaker(job, true)
  const { canvas } = maker
  const config = await encoderFor(kind, canvas.width, canvas.height, fps)
  if (config) {
    const muxer = muxerFor(kind, config.codec, canvas.width, canvas.height, fps)
    let failed: Error | null = null
    const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failed = e) })
    try {
      encoder.configure(config)
      for (let i = 0; i < frames; i++) {
        maker.draw(i / frames)
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) })
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
        frame.close()
        job.progress((i + 1) / frames)
        do await breathe(signal)
        while (encoder.encodeQueueSize > 6 && !failed)
        if (failed) throw failed
      }
      await encoder.flush()
      if (failed) throw failed
      muxer.finalize()
      download(muxer.target.buffer, `${job.name}.${kind}`, `video/${kind}`)
      return kind
    } catch (e) {
      if (signal.aborted) throw e
      // The encoder accepted the settings but could not keep them; record instead.
    } finally {
      if (encoder.state !== 'closed') encoder.close()
    }
  }
  return recordVideo(job, maker, frames, kind)
}

/** Records in real time, for browsers without a video encoder. */
async function recordVideo(job: MotionJob, { canvas, draw }: ReturnType<typeof frameMaker>, frames: number, wanted: VideoKind): Promise<VideoKind> {
  const { signal, motion } = job
  // VP8 before VP9: the slower VP9 falls behind in real time and loses the end of the loop.
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm']
    .sort((a, b) => Number(b.includes(wanted)) - Number(a.includes(wanted)))
    .find((x) => 'MediaRecorder' in window && MediaRecorder.isTypeSupported(x))
  if (!type) throw new Error('This browser cannot save video. Try GIF, or open the app in Chrome or Edge.')
  // Slow engines are drawn ahead of time, or the recording would stutter.
  const stills: ImageBitmap[] = []
  for (let i = 0; i < frames; i++) {
    draw(i / frames)
    stills.push(await createImageBitmap(canvas))
    job.progress(((i + 1) / frames) * 0.5, 'Drawing frames')
    await breathe(signal)
  }
  const ctx = canvas.getContext('2d')!
  const take = async () => {
    const stream = canvas.captureStream(motion.fps)
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16e6 })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()))
    try {
      ctx.drawImage(stills[0], 0, 0)
      recorder.start()
      const start = performance.now()
      const total = loopSeconds(motion) * 1000
      let shown = 0
      for (let at = 0; at < total; at = performance.now() - start) {
        const next = Math.min(frames - 1, Math.floor((at / total) * frames))
        if (next !== shown) ctx.drawImage(stills[next], 0, 0)
        // Redrawing the page too often would steal time from the recording.
        if (Math.floor((next / frames) * 10) !== Math.floor((shown / frames) * 10)) job.progress(0.5 + (at / total) * 0.5, 'Recording')
        shown = next
        await new Promise((resolve) => setTimeout(resolve, 1000 / motion.fps / 2))
        signal.throwIfAborted()
      }
      // Frames still in the encoder are lost when it stops, so let it catch up.
      await new Promise((resolve) => setTimeout(resolve, 400))
    } finally {
      if (recorder.state !== 'inactive') {
        recorder.stop()
        await stopped
      }
      stream.getTracks().forEach((track) => track.stop())
    }
    return new Blob(chunks)
  }
  try {
    // A busy browser sometimes records only a file header, so check and try again.
    for (let tries = 0; tries < 3; tries++) {
      const video = await take()
      if (video.size < 2000) continue
      const kind = type.startsWith('video/mp4') ? 'mp4' : 'webm'
      download(video, `${job.name}.${kind}`, `video/${kind}`)
      return kind
    }
  } finally {
    stills.forEach((still) => still.close())
  }
  throw new Error('The browser recorded an empty video. Close other busy tabs and try again, or use GIF.')
}

export async function exportAnimatedSvg(job: MotionJob, doc: PosterDoc, asset: Asset | null) {
  const svg = await animatedSvg(doc, asset, job.motion, job.progress, () => breathe(job.signal))
  download(svg, `${job.name}-animated.svg`, 'image/svg+xml')
}

export async function exportLottie(job: MotionJob, doc: PosterDoc, asset: Asset | null) {
  const json = await lottieJson(doc, asset, job.motion, job.progress, () => breathe(job.signal))
  download(json, `${job.name}-lottie.json`, 'application/json')
}
