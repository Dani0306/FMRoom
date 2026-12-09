import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

const insert = vi.hoisted(() => vi.fn(async () => ({ error: null })))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { from: () => ({ insert }) } }))
const { useCreateChannel, useJoinChannel } = await import('./mutations.ts')
const { browseQuery, myChannelsQuery } = await import('./queries.ts')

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

describe('useJoinChannel', () => {
  it('joins as me, moves the channel from Browse into my sidebar, counting me', async () => {
    const client = new QueryClient()
    const channel = { id: 'p', name: 'produccion', topic: 'Mezclas', member_count: 2 }
    client.setQueryData(myChannelsQuery.queryKey, [])
    client.setQueryData(browseQuery.queryKey, [channel])
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useJoinChannel(), { wrapper })
    result.current.mutate({ channel, myId: 'me' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(insert).toHaveBeenLastCalledWith({ channel_id: 'p', user_id: 'me' })
    expect(client.getQueryData(browseQuery.queryKey)).toEqual([])
    expect(client.getQueryData(myChannelsQuery.queryKey)).toEqual([
      expect.objectContaining({ id: 'p', role: 'member', member_count: 3, topic: 'Mezclas' }),
    ])
  })
})
