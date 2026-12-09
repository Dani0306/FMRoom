import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'
import { setLastChannel } from '@/lib/last-channel.ts'

export const Route = createFileRoute('/_app/c/$channelId')({ component: ChannelPage })

// Empty until C2. Saves itself as the last channel here, not in `beforeLoad`:
// a hover preload runs `beforeLoad` too, and would save a channel never opened.
function ChannelPage() {
  const t = useT()
  const { channelId } = Route.useParams()

  useEffect(() => {
    setLastChannel(channelId)
  }, [channelId])

  return <PagePlaceholder title={t('page.channel')} />
}
