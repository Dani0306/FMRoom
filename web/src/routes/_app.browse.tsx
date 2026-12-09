import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '@/components/PageHeader.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { BrowseList } from '@/features/channels/components/BrowseList.tsx'
import { useJoinChannel } from '@/features/channels/mutations.ts'
import { useBrowse } from '@/features/channels/queries.ts'
import { filterBrowse } from '@/features/channels/sidebar.ts'
import { useMyProfile } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/_app/browse')({ component: BrowsePage })

function BrowsePage() {
  const t = useT()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const { data: channels, isPending } = useBrowse()
  const { data: me } = useMyProfile()
  const join = useJoinChannel()

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 md:px-6 md:py-10">
      <PageHeader title={t('page.browse')} />
      <Input
        type="search"
        icon={Search}
        aria-label={t('browse.filter')}
        placeholder={t('browse.filter')}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <BrowseList
        channels={filterBrowse(channels ?? [], query)}
        loading={channels === undefined && isPending}
        filtering={query.trim() !== ''}
        joiningId={join.isPending ? (join.variables?.channel.id ?? null) : null}
        onJoin={(channel) => {
          if (!me) return
          join.mutate(
            { channel, myId: me.id },
            {
              onSuccess: async () => {
                await navigate({ to: '/c/$channelId', params: { channelId: channel.id } })
                requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-channel-heading]')?.focus())
              },
              onError: () => showToast({ title: t('browse.joinFailed'), tone: 'danger' }),
            },
          )
        }}
      />
    </main>
  )
}
