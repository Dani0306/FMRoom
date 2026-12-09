import { createFileRoute, redirect } from '@tanstack/react-router'
import { getLastChannel, homeTarget } from '@/lib/last-channel.ts'

// `/` is never a page: it opens the last channel, or Browse when there is none.
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect(homeTarget(getLastChannel()))
  },
})
