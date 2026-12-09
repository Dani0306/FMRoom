import { useNavigate } from '@tanstack/react-router'
import type { RefObject } from 'react'
import { isChannelNameAvailable } from './api.ts'
import { CreateChannelDialog } from './components/CreateChannelDialog.tsx'
import { CreateChannelFailed, useCreateChannel } from './mutations.ts'

// "Crear canal" with its data and its way out, loaded only when the "+" is first pressed (the
// app shell imports it lazily, so the dialog, the mutation and the write stay out of the first
// screen).
export default function CreateChannel({
  open,
  onOpenChange,
  returnFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocus: RefObject<HTMLElement | null>
}) {
  const navigate = useNavigate()
  const create = useCreateChannel()
  return (
    <CreateChannelDialog
      open={open}
      onOpenChange={onOpenChange}
      returnFocus={returnFocus}
      checkName={isChannelNameAvailable}
      onCreate={async (values) => {
        const id = crypto.randomUUID()
        try {
          await create.mutateAsync({ id, ...values })
        } catch (error) {
          return error instanceof CreateChannelFailed ? error.kind : 'unknown'
        }
        onOpenChange(false)
        await navigate({ to: '/c/$channelId', params: { channelId: id } })
        // The dialog left the focus to us: the new channel's heading.
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-channel-heading]')?.focus())
        return null
      }}
    />
  )
}
