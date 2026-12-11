import { Download, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { formatDuration } from '@/lib/format.ts'
import { useT } from '@/lib/i18n/index.ts'
import type { Attachment } from '../api.ts'
import { pictureBox } from '../picture-box.ts'
import { releasePlayback, takePlayback } from '../playback.ts'

type VideoBoxProps = {
  file: Attachment
  /** The poster's signed address; missing while asked for, or when the video has none. */
  poster: string | undefined
  /** The video's address, asked for only when play is pressed. */
  signFile: (path: string) => Promise<string>
  /** Downloads it under its own name: offered when this browser cannot play it. */
  onDownload: (file: Attachment, trigger: HTMLElement) => void
}

type Stage = 'idle' | 'loading' | 'playing' | 'failed'

/**
 * A video (037) in a box reserved from its stored size, so nothing moves (budget 7). Its poster
 * and length show at once; nothing of the video is asked for until play is pressed, and then the
 * browser's own player takes over (full screen, keyboard, screen reader). One video or voice note
 * plays at a time.
 */
export function VideoBox({ file, poster, signFile, onDownload }: VideoBoxProps) {
  const t = useT()
  const video = useRef<HTMLVideoElement>(null)
  const [stage, setStage] = useState<Stage>('idle')
  const [src, setSrc] = useState<string | null>(null)
  const box = pictureBox(file.width ?? 16, file.height ?? 9)

  // Leaving the list (another conversation) stops it.
  useEffect(() => {
    const element = video.current
    return () => {
      element?.pause()
      releasePlayback(element)
    }
  }, [src])

  async function start() {
    setStage('loading')
    try {
      setSrc(await signFile(file.storage_path))
      setStage('playing')
    } catch {
      setStage('failed')
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div
        className="relative max-w-full overflow-hidden rounded-control bg-surface-soft"
        style={{ aspectRatio: `${box.width} / ${box.height}`, width: box.width }}
      >
        {src && stage !== 'failed' ? (
          // A clip someone filmed has no captions to load; an empty <track> would only pretend.
          // oxlint-disable-next-line jsx-a11y/media-has-caption
          <video
            ref={video}
            src={src}
            controls
            autoPlay
            playsInline
            aria-label={file.file_name}
            className="absolute inset-0 size-full bg-media-overlay object-contain"
            onPlay={(event) => takePlayback(event.currentTarget)}
            onError={() => setStage('failed')}
          />
        ) : (
          <>
            {poster ? <img src={poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" /> : null}
            {stage === 'failed' ? null : (
              <button
                type="button"
                aria-label={t('video.play', { name: file.file_name })}
                aria-busy={stage === 'loading' || undefined}
                disabled={stage === 'loading'}
                onClick={() => void start()}
                className="absolute inset-0 flex items-center justify-center rounded-control outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset"
              >
                <span className="flex size-12 items-center justify-center rounded-full bg-media-overlay text-on-media">
                  <Icon icon={Play} />
                </span>
              </button>
            )}
            <span className="pointer-events-none absolute right-1.5 bottom-1.5 rounded-control bg-media-overlay px-1.5 text-caption text-on-media tabular-nums">
              {formatDuration(file.duration_ms ?? 0)}
            </span>
          </>
        )}
      </div>
      {stage === 'failed' ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-small text-muted">{t('video.unplayable')}</p>
          <Button size="sm" variant="secondary" icon={Download} onClick={(event) => onDownload(file, event.currentTarget)}>
            {t('files.save')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
