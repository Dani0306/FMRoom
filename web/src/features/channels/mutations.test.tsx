import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

const insert = vi.hoisted(() => vi.fn(async () => ({ error: null })))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { from: () => ({ insert }) } }))
const { useCreateChannel } = await import('./mutations.ts')
const { myChannelsQuery } = await import('./queries.ts')

describe('useCreateChannel', () => {
  it('sends my id for the channel, with no RETURNING, and puts it in the sidebar as its admin', async () => {
    const client = new QueryClient()
    client.setQueryData(myChannelsQuery.queryKey, [])
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useCreateChannel(), { wrapper })
    result.current.mutate({ id: 'new-id', kind: 'private', name: 'Contratos', topic: null })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(insert).toHaveBeenCalledWith({ id: 'new-id', kind: 'private', name: 'Contratos', topic: null })
    expect(client.getQueryData(myChannelsQuery.queryKey)).toEqual([
      expect.objectContaining({ id: 'new-id', kind: 'private', name: 'Contratos', role: 'admin', unread_count: 0 }),
    ])
  })
})
