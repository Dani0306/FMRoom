import { encodeBest, fitWithin, type Encoded } from '@/lib/image.ts'

// 037: what a video is, read on the device before it is uploaded, with no library: a hidden
// <video> element gives its size and length, and a canvas draws one frame of it as its poster.
// A video this browser cannot read (HEVC in Firefox, say) is sent as a plain file instead.

export type VideoFacts = { width: number; height: number; durationMs: number; poster: Encoded | null }

const WAIT_MS = 10_000

/** Waits for one of the element's events; rejects on `error` or after a while. */
function once(element: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('video timeout')), WAIT_MS)
    const done = () => finish()
    const failed = () => finish(new Error('video unreadable'))
    function finish(error?: Error) {
      clearTimeout(timer)
      element.removeEventListener(event, done)
      element.removeEventListener('error', failed)
      if (error) reject(error)
      else resolve()
    }
    element.addEventListener(event, done)
    element.addEventListener('error', failed)
  })
}

/** `posterSide`: the poster's longest side, as a picture's small copy. */
export async function readVideo(file: Blob, posterSide: number): Promise<VideoFacts | null> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    const loaded = once(video, 'loadeddata')
    video.src = url
    await loaded
    if (!video.videoWidth || !video.videoHeight) return null
    // A recording made in a browser (WebM) often says nothing about its length until the end
    // is asked for: seeking past it makes the element find out.
    if (!Number.isFinite(video.duration)) {
      const found = once(video, 'durationchange')
      video.currentTime = Number.MAX_SAFE_INTEGER
      await found
      if (!Number.isFinite(video.duration)) return null
    }
    const durationMs = Math.round(video.duration * 1000)
    return { width: video.videoWidth, height: video.videoHeight, durationMs, poster: await posterOf(video, posterSide) }
  } catch {
    return null
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

/** A frame a moment in (the very first is often black), drawn small; null if it cannot be. */
async function posterOf(video: HTMLVideoElement, side: number): Promise<Encoded | null> {
  try {
    const seeked = once(video, 'seeked')
    video.currentTime = Math.min(0.5, video.duration / 2)
    await seeked
    const size = fitWithin(video.videoWidth, video.videoHeight, side)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(video, 0, 0, size.width, size.height)
    return await encodeBest(
      (type, quality) => new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no poster'))), type, quality)),
      0.8,
    )
  } catch {
    return null
  }
}
