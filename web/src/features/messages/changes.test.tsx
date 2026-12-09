import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const maybeSingle = vi.hoisted(() => vi.fn())
const update = vi.hoisted(() => vi.fn(() => ({ eq: () => ({ select: () => ({ maybeSingle }) }) })))
vi.mock('@/lib/supabase.ts', () => ({ supabase: { from: () => ({ update }) } }))
vi.mock('@/features/channels/queries.ts', () => ({ noteMessage: () => {}, refreshMyChannels: () => {} }))
const { useChanges } = await import('./mutations.ts')

const message = {
  id: 'm1',
  channel_id: 'c',
  author_id: 'ana',
  body: 'hola',
  reply_to_id: null,
  created_at: '2026-12-09T10:00:00.000Z',
  edited_at: null,
  deleted_at: null,
  attachments: [{ id: 'f', kind: 'file' as const, storage_path: 'c/m1/f.pdf', thumb_path: null, file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 1, width: null, height: null, duration_ms: null, waveform: null }],
  mentions: [],
}

function setup() {
  const client = new QueryClient()
  client.setQueryData(['messages', 'c'], { pages: [[message]], pageParams: [null] })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result } = renderHook(() => useChanges(), { wrapper })
  const cached = () => (client.getQueryData(['messages', 'c']) as { pages: (typeof message)[][] }).pages[0]![0]!
  return { changes: result.current, cached }
}

afterEach(() => vi.unstubAllGlobals())

describe('useChanges', () => {
  it('an edit shows at once, then the stored message, keeping its files', async () => {
    const { changes, cached } = setup()
    let answer: (value: unknown) => void = () => {}
    maybeSingle.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const done = changes.edit(message, 'hola de nuevo')
    expect(cached()).toMatchObject({ body: 'hola de nuevo', edited_at: expect.any(String) })
    expect(update).toHaveBeenLastCalledWith({ body: 'hola de nuevo' })
    // The row as the API returns it: no files or mentions in it.
    const { attachments: _files, mentions: _mentions, ...row } = message
    answer({ data: { ...row, body: 'hola de nuevo', edited_at: '2026-12-09T10:05:00.000Z' }, error: null })
    expect(await done).toBeNull()
    expect(cached()).toMatchObject({ body: 'hola de nuevo', edited_at: '2026-12-09T10:05:00.000Z', attachments: [expect.objectContaining({ id: 'f' })] })
  })

  it('a refused edit puts the message back and says why', async () => {
    const { changes, cached } = setup()
    maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await changes.edit(message, 'no')).toBe('refused')
    expect(cached()).toEqual(message)
  })

  it('a delete shows "deleted" at once; a failure puts it back', async () => {
    const { changes, cached } = setup()
    maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    const done = changes.remove(message)
    expect(cached()).toMatchObject({ body: '', deleted_at: expect.any(String) })
    expect(await done).toBe('network')
    expect(cached()).toEqual(message)
  })

  it('offline, nothing is tried and nothing changes', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    update.mockClear()
    const { changes, cached } = setup()
    expect(await changes.remove(message)).toBe('network')
    expect(update).not.toHaveBeenCalled()
    expect(cached()).toEqual(message)
  })
})
