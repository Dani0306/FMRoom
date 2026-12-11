import { Link } from '@tanstack/react-router'
import { FileText, Film, Image } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Highlight } from '@/components/ui/Highlight.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { dayLabel, fileTypeLabel, formatSize, formatTime } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { SearchKind, SearchResult } from '../api.ts'
import { markMatches, snippet } from '../match.ts'

type SearchResultsProps = {
  kind: SearchKind
  results: SearchResult[]
  words: string[]
  /** hint: fewer than 2 letters typed; loading: nothing to show yet; error: the request failed. */
  state: 'hint' | 'loading' | 'error' | 'ready'
  hasMore: boolean
  loadingMore: boolean
  onMore: () => void
  onRetry: () => void
  /** "#general", or the other person's name for a direct message. */
  whereOf: (channelId: string) => string
  authorOf: (authorId: string) => string
}

/** A search's results: where, who and when, and what matched, each opening its message. */
export function SearchResults({ kind, results, words, state, hasMore, loadingMore, onMore, onRetry, whereOf, authorOf }: SearchResultsProps) {
  const t = useT()
  const locale = useLocale()
  // Today and yesterday as of when the results first showed.
  const [now] = useState(() => new Date())

  if (state === 'hint') return <p className="text-small text-muted">{t('search.hint')}</p>
  if (state === 'loading') {
    return (
      <div className="flex flex-col divide-y divide-divider" aria-hidden="true">
        {['w-3/4', 'w-1/2', 'w-2/3'].map((width) => (
          <div key={width} className="flex flex-col gap-2 py-3">
            <Skeleton className="h-3 w-48" />
            <Skeleton className={`h-4 ${width}`} />
          </div>
        ))}
      </div>
    )
  }
  if (state === 'error') {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-body">{t('search.failed')}</p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('messages.retry')}
        </Button>
      </div>
    )
  }
  if (results.length === 0) return <p className="text-body text-muted">{t('search.none')}</p>

  const when = (iso: string) => {
    const day = dayLabel(iso, now, locale)
    const date = 'relative' in day ? t(day.relative === 'today' ? 'messages.today' : 'messages.yesterday') : day.text
    return `${date}, ${formatTime(iso, locale)}`
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-divider">
        {results.map((result) => {
          const meta = [whereOf(result.channel_id), authorOf(result.author_id), when(result.created_at)]
          if (kind === 'files' && result.mime_type && result.file_name) {
            meta.push(fileTypeLabel(result.mime_type, result.file_name))
            if (result.size_bytes !== null) meta.push(formatSize(result.size_bytes, locale))
          }
          return (
            <li key={result.file_id ?? result.message_id}>
              <Link
                to="/c/$channelId"
                params={{ channelId: result.channel_id }}
                search={{ at: result.message_id }}
                className="-mx-2 flex min-h-11 gap-3 rounded-control px-2 py-3 text-text no-underline hover:bg-surface-hover"
              >
                {kind === 'files' ? (
                  <Icon icon={result.file_kind === 'image' ? Image : result.file_kind === 'video' ? Film : FileText} size="sm" className="mt-0.5 shrink-0 text-muted" />
                ) : null}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-caption break-words text-muted">{meta.join(' · ')}</span>
                  <span className="line-clamp-3 text-body break-words">
                    {kind === 'files' ? (
                      <Highlight parts={markMatches(result.file_name ?? '', words, 'anywhere')} />
                    ) : (
                      <Highlight parts={markMatches(snippet(result.body ?? '', words), words, 'start')} />
                    )}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {hasMore ? (
        <Button variant="secondary" className="self-start" loading={loadingMore} onClick={onMore}>
          {t('search.more')}
        </Button>
      ) : null}
    </div>
  )
}
