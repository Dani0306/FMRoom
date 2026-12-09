import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

const insert = vi.hoisted(() => vi.fn(async () => ({ error: null })))
const rpc = vi.hoisted(() => vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: 'new-dm', error: null })))
const navigate = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { from: () => ({ insert }), rpc } }))
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))
const { knownDm, useCreateChannel, useJoinChannel, useOpenDm } = await import('./mutations.ts')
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

describe('useOpenDm', () => {
  const known = { id: 'dm-beto', kind: 'dm', dm_user_id: 'beto' }
  function setup() {
    const client = new QueryClient()
    client.setQueryData(myChannelsQuery.queryKey, [{ id: 'g', kind: 'public', dm_user_id: null }, known] as never)
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    return { client, ...renderHook(() => useOpenDm(), { wrapper }) }
  }

  it('finds a known direct message in the cache', () => {
    expect(knownDm([known as never], 'beto')).toBe('dm-beto')
    expect(knownDm([known as never], 'caro')).toBeNull()
  })

  it('opens a known one at once, with no request', async () => {
    rpc.mockClear()
    const { result } = setup()
    const leaving = vi.fn()
    expect(await result.current.open('beto', leaving)).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
    expect(leaving).toHaveBeenCalledOnce()
    expect(navigate).toHaveBeenLastCalledWith({ to: '/c/$channelId', params: { channelId: 'dm-beto' } })
  })

  it('starts a new one through open_dm(), and puts it in the sidebar before going there', async () => {
    const { result, client } = setup()
    expect(await result.current.open('caro')).toBeNull()
    expect(rpc).toHaveBeenCalledWith('open_dm', { p_user_id: 'caro' })
    expect(client.getQueryData(myChannelsQuery.queryKey)).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'new-dm', kind: 'dm', dm_user_id: 'caro', notify: 'all', last_message_at: null })]),
    )
    expect(navigate).toHaveBeenLastCalledWith({ to: '/c/$channelId', params: { channelId: 'new-dm' } })
  })

  it('says why it could not, and goes nowhere', async () => {
    navigate.mockClear()
    rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'that person cannot receive messages' } })
    const { result } = setup()
    const leaving = vi.fn()
    expect(await result.current.open('gone', leaving)).toBe('not_active')
    expect(leaving).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.pendingId).toBeNull())
  })
})
