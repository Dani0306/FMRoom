import { fileFor, MAX_VOICE_MS, pickRecordingType } from './formats.ts'
import { toPeaks } from './peaks.ts'

// Recording a voice note (M7), loaded on the first press of the microphone. One stream feeds both
// the MediaRecorder and an AnalyserNode: the analyser gives the live level and the levels the peaks
// are made from, and the length is measured with the clock, because a recorded file often lacks it.

export type RecordingErrorKind = 'denied' | 'noDevice' | 'unsupported' | 'unknown'

export class RecordingFailed extends Error {
  readonly kind: RecordingErrorKind
  constructor(kind: RecordingErrorKind) {
    super(`Recording failed: ${kind}`)
    this.kind = kind
  }
}

export type Recorded = { file: File; durationMs: number; waveform: number[] }

export type Recording = {
  /** How long it has been recording. */
  elapsed: () => number
  /** Stops and hands the note over. */
  stop: () => Promise<Recorded>
  /** Stops and throws it away. */
  cancel: () => void
}

const SAMPLE_MS = 50

/** Why the browser said no, in the words the panel shows. */
export function errorKind(error: unknown): RecordingErrorKind {
  const name = (error as { name?: string } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noDevice'
  return 'unknown'
}

export async function startRecording(onLevel: (level: number) => void): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new RecordingFailed('unsupported')
  const type = pickRecordingType((candidate) => MediaRecorder.isTypeSupported(candidate))
  if (!type) throw new RecordingFailed('unsupported')

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  } catch (error) {
    throw new RecordingFailed(errorKind(error))
  }

  const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 64_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }

  const context = new AudioContext()
  const analyser = context.createAnalyser()
  analyser.fftSize = 1024
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const levels: number[] = []
  const sampler = setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const sample of samples) sum += sample * sample
    const level = Math.sqrt(sum / samples.length)
    levels.push(level)
    onLevel(Math.min(1, level * 4))
  }, SAMPLE_MS)

  const started = performance.now()
  recorder.start(1000)

  const release = () => {
    clearInterval(sampler)
    for (const track of stream.getTracks()) track.stop()
    void context.close().catch(() => {})
  }

  return {
    elapsed: () => Math.min(MAX_VOICE_MS, performance.now() - started),
    stop: () =>
      new Promise<Recorded>((resolve) => {
        const durationMs = Math.min(MAX_VOICE_MS, Math.round(performance.now() - started))
        recorder.onstop = () => {
          release()
          const { extension, mimeType } = fileFor(recorder.mimeType || type)
          const blob = new Blob(chunks, { type: mimeType })
          resolve({ file: new File([blob], `nota-de-voz.${extension}`, { type: mimeType }), durationMs, waveform: toPeaks(levels) })
        }
        if (recorder.state === 'inactive') recorder.onstop(new Event('stop'))
        else recorder.stop()
      }),
    cancel: () => {
      recorder.onstop = null
      if (recorder.state !== 'inactive') recorder.stop()
      release()
    },
  }
}
