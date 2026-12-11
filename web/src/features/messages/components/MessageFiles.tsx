import { Download, FileText } from 'lucide-react'
import { Icon } from '@/components/ui/Icon.tsx'
import { fileTypeLabel, formatSize } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { Attachment } from '../api.ts'
import { pictureBox } from '../picture-box.ts'
import { VideoBox } from './VideoBox.tsx'
import { VoiceNote } from './VoiceNote.tsx'

type MessageFilesProps = {
  files: Attachment[]
  /** Signed addresses of the small copies, by path; missing while asked for (or offline). */
  urls: Record<string, string>
  onOpen: (file: Attachment, trigger: HTMLElement) => void
  /** A voice note's address, asked for when it is played (M7). */
  signFile: (path: string) => Promise<string>
}

/**
 * A message's pictures and files (M6). Pictures keep their space from their stored size, so
 * nothing moves when they load (budget 7): one alone in its own shape, several as square tiles.
 * Videos (037) are a box of their own size too, playing in place. Other files are a card with the
 * name, type and size; a press downloads them.
 */
export function MessageFiles({ files, urls, onOpen, signFile }: MessageFilesProps) {
  const t = useT()
  const locale = useLocale()
  const pictures = files.filter((file) => file.kind === 'image' && file.width && file.height)
  const voices = files.filter((file) => file.kind === 'voice' && file.duration_ms !== null)
  const videos = files.filter((file) => file.kind === 'video' && file.width && file.height)
  const others = files.filter((file) => !pictures.includes(file) && !voices.includes(file) && !videos.includes(file))
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      {pictures.length > 0 ? (
        <div className={pictures.length > 1 ? 'grid max-w-(--picture-grid-width) grid-cols-2 gap-1.5' : 'flex'}>
          {pictures.map((file) => {
            const url = urls[file.thumb_path ?? file.storage_path]
            const box = pictureBox(file.width ?? 1, file.height ?? 1)
            return (
              <button
                key={file.id}
                type="button"
                aria-label={t('files.openPicture', { name: file.file_name })}
                onClick={(event) => onOpen(file, event.currentTarget)}
                // The box alone decides its size: the picture is laid over it, never in its flow, so
                // a small copy whose shape differs by a fraction of a pixel moves nothing (budget 7).
                className="relative max-w-full overflow-hidden rounded-control bg-surface-soft"
                style={pictures.length > 1 ? { aspectRatio: '1' } : { aspectRatio: `${box.width} / ${box.height}`, width: box.width }}
              >
                {url ? <img src={url} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" /> : null}
              </button>
            )
          })}
        </div>
      ) : null}
      {videos.map((file) => (
        <VideoBox key={file.id} file={file} poster={file.thumb_path ? urls[file.thumb_path] : undefined} signFile={signFile} onDownload={onOpen} />
      ))}
      {voices.map((file) => (
        <VoiceNote key={file.id} file={file} signFile={signFile} />
      ))}
      {others.map((file) => (
        <button
          key={file.id}
          type="button"
          aria-label={t('files.download', { name: file.file_name })}
          onClick={(event) => onOpen(file, event.currentTarget)}
          className="flex min-h-14 w-full max-w-(--file-card-width) items-center gap-3 rounded-control border border-border bg-surface px-3 py-2 text-left hover:bg-surface-hover"
        >
          <Icon icon={FileText} className="shrink-0 text-muted" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-small font-medium text-text">{file.file_name}</span>
            <span className="text-caption text-muted">
              {fileTypeLabel(file.mime_type, file.file_name)} · {formatSize(file.size_bytes, locale)}
            </span>
          </span>
          <Icon icon={Download} size="sm" className="shrink-0 text-muted" />
        </button>
      ))}
    </div>
  )
}
