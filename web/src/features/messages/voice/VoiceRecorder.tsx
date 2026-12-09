import { SendHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { formatDuration } from '@/lib/format.ts'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { MAX_VOICE_MS } from './formats.ts'
import { RecordingFailed, startRecording, type Recorded, type Recording, type RecordingErrorKind } from './recorder.ts'

type VoiceRecorderProps = {
  /** Uploads and sends the note; throws if it could not. */
  onSend: (recorded: Recorded, onProgress: (share: number) => void) => Promise<void>
  /** Discarded, sent, or closed after a refusal: the composer comes back. */
  onClose: () => void
}

type Phase =
  | { kind: 'starting' }
  | { kind: 'recording'; recording: Recording }
  | { kind: 'held'; recorded: Recorded }
  | { kind: 'sending'; recorded: Recorded; progress: number }
  | { kind: 'failed'; recorded: Recorded }
  | { kind: 'refused'; reason: RecordingErrorKind }

const refusal: Record<RecordingErrorKind, Key> = {
  denied: 'voice.denied',
  noDevice: 'voice.noDevice',
  unsupported: 'voice.unsupported',
  unknown: 'voice.unknown',
}

/**
 * A voice note being recorded (M7), in the composer's place: the time and the level while it
 * records, then Enviar or Descartar. Five minutes at most. A refused microphone says how to allow
 * it, and asks again on "Intentar de nuevo": never a dead button. Loaded on the first press.
 */
export default function VoiceRecorder({ onSend, onClose }: VoiceRecorderProps) {
  const t = useT()
  const [phase, setPhase] = useState<Phase>({ kind: 'starting' })
  const [elapsed, setElapsed] = useState(0)
  const level = useRef<HTMLSpanElement>(null)
  const [attempt, setAttempt] = useState(0)

  // Asks for the microphone (only ever after a press: this panel opens on one).
  useEffect(() => {
    let live: Recording | null = null
    let cancelled = false
    startRecording((value) => {
      if (level.current) level.current.style.transform = `scaleX(${value})`
    })
      .then((recording) => {
        if (cancelled) return recording.cancel()
        live = recording
        setPhase({ kind: 'recording', recording })
      })
      .catch((error: unknown) => {
        if (!cancelled) setPhase({ kind: 'refused', reason: error instanceof RecordingFailed ? error.kind : 'unknown' })
      })
    return () => {
      cancelled = true
      live?.cancel()
    }
  }, [attempt])

  // The time, and the five-minute limit: there it stops by itself and keeps the note.
  const recording = phase.kind === 'recording' ? phase.recording : null
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => {
      const now = recording.elapsed()
      setElapsed(now)
      if (now >= MAX_VOICE_MS) {
        clearInterval(timer)
        void recording.stop().then((recorded) => setPhase({ kind: 'held', recorded }))
      }
    }, 250)
    return () => clearInterval(timer)
  }, [recording])

  async function send() {
    let recorded: Recorded
    if (phase.kind === 'recording') recorded = await phase.recording.stop()
    else if (phase.kind === 'held' || phase.kind === 'failed') recorded = phase.recorded
    else return
    setPhase({ kind: 'sending', recorded, progress: 0 })
    try {
      await onSend(recorded, (progress) => setPhase((current) => (current.kind === 'sending' ? { ...current, progress } : current)))
      onClose()
    } catch {
      setPhase({ kind: 'failed', recorded })
    }
  }

  function discard() {
    if (phase.kind === 'recording') phase.recording.cancel()
    onClose()
  }

  if (phase.kind === 'refused') {
    return (
      <div className="flex flex-col gap-2">
        <InlineAlert tone="danger">
          <span className="flex flex-col gap-1">
            <span>{t(refusal[phase.reason])}</span>
            {phase.reason === 'denied' ? (
              <>
                <span>{t('voice.deniedChrome')}</span>
                <span>{t('voice.deniedSafari')}</span>
                <span>{t('voice.deniedIphone')}</span>
              </>
            ) : null}
          </span>
        </InlineAlert>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('voice.close')}
          </Button>
          {phase.reason !== 'unsupported' ? (
            <Button
              variant="secondary"
              onClick={() => {
                setPhase({ kind: 'starting' })
                setAttempt((count) => count + 1)
              }}
            >
              {t('voice.tryAgain')}
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  const sending = phase.kind === 'sending'
  return (
    <div className="flex flex-col gap-1.5">
      {phase.kind === 'held' && elapsed >= MAX_VOICE_MS ? <p className="text-caption text-muted">{t('voice.limit')}</p> : null}
      {phase.kind === 'failed' ? <p className="text-caption text-danger">{t('voice.failed')}</p> : null}
      <div className="flex min-h-(--control-height) items-center gap-2">
        <IconButton icon={Trash2} label={t('voice.discard')} disabled={sending} onClick={discard} />
        <div className="flex min-w-0 flex-1 items-center gap-3 rounded-control bg-surface-soft px-3 py-2">
          {sending ? (
            <div
              role="progressbar"
              aria-label={t('voice.sending')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(phase.progress * 100)}
              className="h-1 flex-1 overflow-hidden rounded-full bg-divider"
            >
              <div className="h-full origin-left bg-action" style={{ transform: `scaleX(${phase.progress})` }} />
            </div>
          ) : (
            <>
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-danger motion-safe:animate-pulse" />
              <span role="timer" className="text-small text-text tabular-nums">
                {/* A running clock counts whole seconds, as a stopwatch does. */}
                {t('voice.recording')} {formatDuration(Math.floor(elapsed / 1000) * 1000)}
              </span>
              {/* The level is for the eyes (it changes 20 times a second); the time is what is read. */}
              <span aria-hidden="true" title={t('voice.level')} className="h-1.5 flex-1 overflow-hidden rounded-full bg-divider">
                <span ref={level} className="block h-full origin-left bg-action" style={{ transform: 'scaleX(0)' }} />
              </span>
            </>
          )}
        </div>
        {phase.kind === 'failed' ? (
          <Button variant="secondary" onClick={() => void send()}>
            {t('voice.retry')}
          </Button>
        ) : (
          <IconButton icon={SendHorizontal} label={t('voice.send')} variant="primary" disabled={sending || phase.kind === 'starting'} onClick={() => void send()} />
        )}
      </div>
    </div>
  )
}
