import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

// The update chain: from('channel_members').update(…).eq(…).eq(…).select('notify').
const answer = vi.hoisted(() => ({ current: { data: [{ notify: 'none' }] as unknown, error: null as unknown } }))
const calls = vi.hoisted(() => ({ update: [] as unknown[], eq: [] as unknown[][] }))
vi.mock('@/lib/supabase.ts', () => {
  const chain = {
    update: (values: unknown) => (calls.update.push(values), chain),
    eq: (...args: unknown[]) => (calls.eq.push(args), chain),
    select: async () => answer.current,
  }
  return { supabase: { from: () => chain } }
})
const { useSetNotify } = await import('./mutations.ts')
const { myChannelsQuery } = await import('./queries.ts')

const setup = () => {
  const client = new QueryClient()
  client.setQueryData(myChannelsQuery.queryKey, [{ id: 'g', notify: 'mentions' }] as never)
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const level = () => (client.getQueryData(myChannelsQuery.queryKey) as { notify: string }[])[0]!.notify
  return { client, wrapper, level }
}

describe('useSetNotify', () => {
  it('shows the new level at once and writes my own row only', async () => {
    answer.current = { data: [{ notify: 'none' }], error: null }
    const { wrapper, level } = setup()
    const { result } = renderHook(() => useSetNotify('g', 'ana'), { wrapper })
    result.current.mutate('none')
    await waitFor(() => expect(level()).toBe('none'))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(calls.update.at(-1)).toEqual({ notify: 'none' })
    expect(calls.eq.slice(-2)).toEqual([
      ['channel_id', 'g'],
      ['user_id', 'ana'],
    ])
  })

  it('puts the old level back when the database refuses', async () => {
    answer.current = { data: null, error: { code: '42501', message: 'only the person changes their notifications' } }
    const { wrapper, level } = setup()
    const { result } = renderHook(() => useSetNotify('g', 'ana'), { wrapper })
    result.current.mutate('all')
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(level()).toBe('mentions')
  })

  it('takes a row that did not change (no longer in it, or not active) as a refusal', async () => {
    answer.current = { data: [], error: null }
    const { wrapper, level } = setup()
    const { result } = renderHook(() => useSetNotify('g', 'ana'), { wrapper })
    result.current.mutate('none')
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toMatchObject({ kind: 'refused' })
    expect(level()).toBe('mentions')
  })
})
