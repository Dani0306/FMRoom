import { dehydrate, QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider, type Persister } from '@tanstack/react-query-persist-client'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase.ts', () => ({ supabase: {} }))
vi.mock('@/features/channels/queries.ts', () => ({ noteMessage: () => {}, refreshMyChannels: () => {} }))
const { OUTBOX_KEY, useOutbox, useRestoreOutbox } = await import('./queries.ts')

const waiting = {
  id: 'm1',
  channel_id: 'c',
  author_id: 'ana',
  body: 'Sin red',
  reply_to_id: null,
  created_at: '2026-12-09T10:00:00.000Z',
  edited_at: null,
  deleted_at: null,
  attachments: [],
  mentions: [],
  state: 'sending' as const,
}

/** The device's copy, read back slowly (IndexedDB on a busy phone). */
function slowPersister(): Persister {
  const saved = new QueryClient()
  saved.setQueryData(OUTBOX_KEY, [waiting], { updatedAt: Date.now() - 60_000 })
  return {
    persistClient: async () => {},
    removeClient: async () => {},
    restoreClient: () =>
      new Promise((resolve) => setTimeout(() => resolve({ timestamp: Date.now(), buster: '', clientState: dehydrate(saved) }), 50)),
  }
}

function Outbox({ client }: { client: QueryClient }) {
  useRestoreOutbox(client)
  const outbox = useOutbox(client)
  return <p>{outbox.map((entry) => `${entry.body}: ${entry.state}`).join(', ') || 'vacío'}</p>
}

describe('the outbox after a reload', () => {
  it('keeps a message that was on its way, as not sent, however slowly the device copy comes back', async () => {
    const client = new QueryClient()
    render(
      <PersistQueryClientProvider client={client} persistOptions={{ persister: slowPersister() }}>
        <Outbox client={client} />
      </PersistQueryClientProvider>,
    )
    expect(await screen.findByText('Sin red: failed')).toBeInTheDocument()
  })
})
