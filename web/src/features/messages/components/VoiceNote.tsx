import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { cx } from '@/lib/cx.ts'
import { formatDuration } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { Attachment } from '../api.ts'

type VoiceNoteProps = {
  file: Attachment
  /** The note's address, asked for on the first press of play (never before: nothing downloads). */
  signFile: (path: string) => Promise<string>
}

const SPEEDS = [1, 1.5, 2] as const
const STEP_MS = 5000

// One note plays at a time: starting one pauses whichever was playing.
let nowPlaying: HTMLAudioElement | null = null

/**
 * A voice note (M7): its peaks and length drawn from stored numbers, so it shows before anything is
 * downloaded; play and pause, seek on the bars (a slider), and 1×, 1.5×, 2×. Its height never
 * changes (budget 7).
 */
export function VoiceNote({ file, signFile }: VoiceNoteProps) {
  const t = useT()
  const locale = useLocale()
  const audio = useRef<HTMLAudioElement>(null)
  const total = file.duration_ms ?? 0
  const peaks = file.waveform ?? []
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)
  const [loading, setLoading] = useState(false)
  const loaded = useRef(false)

  // Leaving the list (another conversation) stops it.
  useEffect(() => {
    const element = audio.current
    return () => {
      element?.pause()
      if (nowPlaying === element) nowPlaying = null
    }
  }, [])

  async function load(element: HTMLAudioElement) {
    if (loaded.current) return
    setLoading(true)
    try {
      element.src = await signFile(file.storage_path)
      element.playbackRate = speed
      element.currentTime = position / 1000
      loaded.current = true
    } finally {
      setLoading(false)
    }
  }

  async function toggle() {
    const element = audio.current
    if (!element) return
    if (!element.paused) return element.pause()
    await load(element)
    if (nowPlaying && nowPlaying !== element) nowPlaying.pause()
    nowPlaying = element
    // Over: from the start.
    if (position >= total - 50) element.currentTime = 0
    await element.play().catch(() => {})
  }

  function seek(ms: number) {
    const next = Math.max(0, Math.min(total, ms))
    setPosition(next)
    if (audio.current && loaded.current) audio.current.currentTime = next / 1000
  }

  function seekAt(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    seek(((event.clientX - box.left) / box.width) * total)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowRight: STEP_MS, ArrowUp: STEP_MS, ArrowLeft: -STEP_MS, ArrowDown: -STEP_MS }
    if (event.key in moves) seek(position + moves[event.key]!)
    else if (event.key === 'Home') seek(0)
    else if (event.key === 'End') seek(total)
    else return
    event.preventDefault()
  }

  function nextSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!
    setSpeed(next)
    if (audio.current) audio.current.playbackRate = next
  }

  const played = total > 0 ? position / total : 0
  const speedLabel = `${new Intl.NumberFormat(locale).format(speed)}×`
  return (
    <div className="flex h-11 w-full max-w-(--voice-note-width) items-center gap-2 rounded-control border border-border bg-surface ps-1 pe-2">
      {/* A voice note has no transcript in version 1 (transcription is not in the plan), so there is
          nothing to caption; its length and position are read by the slider. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime * 1000)}
        onEnded={() => {
          setPlaying(false)
          setPosition(total)
        }}
      />
      <IconButton icon={playing ? Pause : Play} label={t(playing ? 'voice.pause' : 'voice.play')} size="sm" disabled={loading} onClick={() => void toggle()} />
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('voice.position')}
        aria-valuemin={0}
        aria-valuemax={Math.round(total / 1000)}
        aria-valuenow={Math.round(position / 1000)}
        aria-valuetext={t('voice.positionText', { current: formatDuration(position), total: formatDuration(total) })}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          seekAt(event)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seekAt(event)
        }}
        // The whole row's height is the target (44 px); the bars are drawn in the middle of it.
        className="flex h-11 min-w-0 flex-1 cursor-pointer touch-none items-center rounded-control"
      >
        <span aria-hidden="true" className="flex h-7 w-full items-center gap-px">
          {peaks.map((peak, index) => (
            <span
              key={index}
              className={cx('min-w-px flex-1 rounded-full', index / peaks.length < played ? 'bg-action' : 'bg-muted')}
              style={{ height: `${peak}%` }}
            />
          ))}
        </span>
      </div>
      <span className="w-9 shrink-0 text-right text-caption text-muted tabular-nums">{formatDuration(playing || position > 0 ? Math.floor(position / 1000) * 1000 : total)}</span>
      <button
        type="button"
        aria-label={t('voice.speed', { speed: speedLabel })}
        onClick={nextSpeed}
        className="h-11 min-w-11 shrink-0 rounded-control px-1 text-caption font-semibold text-muted tabular-nums hover:bg-surface-hover"
      >
        {speedLabel}
      </button>
    </div>
  )
}
