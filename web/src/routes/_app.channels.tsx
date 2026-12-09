import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useMediaQuery } from '@/lib/use-media-query.ts'

// The list of my channels on a phone: the shell shows the sidebar filling the screen here.
// From 768 px the sidebar is always beside the page, so this address opens the last channel.
export const Route = createFileRoute('/_app/channels')({ component: ChannelList })

function ChannelList() {
  const wide = useMediaQuery('(min-width: 48rem)')
  const navigate = useNavigate()
  useEffect(() => {
    if (wide) void navigate({ to: '/', replace: true })
  }, [wide, navigate])
  return null
}
