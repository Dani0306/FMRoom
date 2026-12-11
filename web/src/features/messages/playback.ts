// One voice note or video plays at a time (M7, 037): starting one pauses whichever was playing.
let now: HTMLMediaElement | null = null

export function takePlayback(element: HTMLMediaElement) {
  if (now && now !== element) now.pause()
  now = element
}

export function releasePlayback(element: HTMLMediaElement | null) {
  if (element && now === element) now = null
}
