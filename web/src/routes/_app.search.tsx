import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PageHeader } from '@/components/PageHeader.tsx'
import { Checkbox } from '@/components/ui/Checkbox.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { Tabs } from '@/components/ui/Tabs.tsx'
import { useMyChannels } from '@/features/channels/queries.ts'
import { useDirectory } from '@/features/members/queries.ts'
import { SearchResults } from '@/features/search/components/SearchResults.tsx'
import { searchable, searchWords } from '@/features/search/match.ts'
import { useSearch, type SearchKind } from '@/features/search/queries.ts'
import { useT } from '@/lib/i18n/index.ts'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** q: the words; tab: Files (Messages otherwise); in: the conversation it was opened from; only: just that one. */
type SearchParams = { q?: string; tab?: 'files'; in?: string; only?: true }

export const Route = createFileRoute('/_app/search')({
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    ...(typeof search.q === 'string' && search.q.trim() ? { q: search.q.trim() } : {}),
    ...(search.tab === 'files' ? { tab: 'files' as const } : {}),
    ...(typeof search.in === 'string' && ID.test(search.in) ? { in: search.in } : {}),
    ...(search.only === true ? { only: true as const } : {}),
  }),
  component: SearchPage,
})

function SearchPage() {
  const t = useT()
  const navigate = useNavigate({ from: Route.fullPath })
  const params = Route.useSearch()
  const [typed, setTyped] = useState(params.q ?? '')
  const field = useRef<HTMLInputElement>(null)

  // Opened with nothing to look for: straight to the field (decided once, at opening).
  const openedEmpty = useRef(!params.q)
  useEffect(() => {
    if (openedEmpty.current) field.current?.focus()
  }, [])

  // The address follows the field after a pause, so a reload or Back keeps the search.
  useEffect(() => {
    const words = typed.trim()
    if (words === (params.q ?? '')) return
    const pause = window.setTimeout(() => {
      void navigate({ search: (previous) => ({ ...previous, q: words || undefined }), replace: true })
    }, 250)
    return () => window.clearTimeout(pause)
  }, [typed, params.q, navigate])

  const query = params.q ?? ''
  const kind: SearchKind = params.tab === 'files' ? 'files' : 'messages'
  const { data: channels } = useMyChannels()
  const { data: directory } = useDirectory()
  const nameOf = useMemo(() => {
    const names = new Map((directory ?? []).map((person) => [person.id, person.display_name || person.username || '']))
    return (personId: string | null) => (personId ? names.get(personId) || t('messages.someone') : t('messages.someone'))
  }, [directory, t])
  const conversations = useMemo(() => new Map((channels ?? []).map((channel) => [channel.id, channel])), [channels])
  const whereOf = (channelId: string) => {
    const channel = conversations.get(channelId)
    if (!channel) return ''
    return channel.kind === 'dm' ? nameOf(channel.dm_user_id) : `#${channel.name ?? ''}`
  }

  // "Solo en #canal": the conversation the search was opened from, if I am in it.
  const from = params.in ? conversations.get(params.in) : undefined
  const results = useSearch(query, kind, params.only && from ? from.id : null)
  const rows = results.data?.pages.flat() ?? []
  const state = !searchable(query) ? 'hint' : results.isError && !results.data ? 'error' : !results.data ? 'loading' : 'ready'

  const list = (
    <SearchResults
      kind={kind}
      results={rows}
      words={searchWords(query)}
      state={state}
      hasMore={results.hasNextPage}
      loadingMore={results.isFetchingNextPage}
      onMore={() => void results.fetchNextPage()}
      onRetry={() => void results.refetch()}
      whereOf={whereOf}
      authorOf={nameOf}
    />
  )

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6 md:px-6 md:py-10">
      <PageHeader title={t('page.search')} />
      <Input
        ref={field}
        type="search"
        icon={Search}
        aria-label={t('search.field')}
        placeholder={t('search.field')}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      {from ? (
        <Checkbox
          label={from.kind === 'dm' ? t('search.onlyWith', { name: nameOf(from.dm_user_id) }) : t('search.onlyIn', { name: from.name ?? '' })}
          checked={params.only === true}
          onCheckedChange={(only) => void navigate({ search: (previous) => ({ ...previous, only: only ? true : undefined }), replace: true })}
        />
      ) : null}
      <Tabs
        label={t('search.tabs')}
        value={kind}
        onValueChange={(next) => void navigate({ search: (previous) => ({ ...previous, tab: next === 'files' ? 'files' : undefined }), replace: true })}
        items={[
          { value: 'messages', label: t('search.messages'), content: kind === 'messages' ? list : null },
          { value: 'files', label: t('search.files'), content: kind === 'files' ? list : null },
        ]}
      />
    </main>
  )
}
