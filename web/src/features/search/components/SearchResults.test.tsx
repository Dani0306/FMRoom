import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SearchResult } from '../api.ts'
import { SearchResults } from './SearchResults.tsx'

const channelId = '6b1c0f4e-2f7e-4a0b-8a39-51c2f1d7e001'
const result = (over: Partial<SearchResult> = {}): SearchResult => ({
  message_id: '0d6f6a1e-7a0c-4f43-9a55-3c1f5a3f9b10',
  channel_id: channelId,
  author_id: 'ana',
  created_at: '2026-12-01T15:30:00.000Z',
  body: 'La canción nueva está lista',
  file_id: null,
  file_name: null,
  file_kind: null,
  mime_type: null,
  size_bytes: null,
  ...over,
})

async function withRouter(ui: ReactNode) {
  const root = createRootRoute({ component: () => ui })
  const channel = createRoute({ getParentRoute: () => root, path: '/c/$channelId', validateSearch: (s: Record<string, unknown>) => s })
  const router = createRouter({ routeTree: root.addChildren([channel]), history: createMemoryHistory({ initialEntries: ['/'] }) })
  render(<RouterProvider router={router} />)
  await screen.findByRole('main', {}, { timeout: 1000 }).catch(() => undefined)
  return router
}

const base = { words: ['cancion'], hasMore: false, loadingMore: false, onMore: () => {}, onRetry: () => {}, whereOf: () => '#general', authorOf: () => 'Ana' }

describe('search results', () => {
  it('a message: where, who and when, the match marked, opening its message', async () => {
    await withRouter(<main><SearchResults kind="messages" results={[result()]} state="ready" {...base} /></main>)
    const link = await screen.findByRole('link')
    expect(link).toHaveAttribute('href', `/c/${channelId}?at=0d6f6a1e-7a0c-4f43-9a55-3c1f5a3f9b10`)
    expect(link).toHaveTextContent(/#general · Ana · /)
    expect(link.querySelector('mark')).toHaveTextContent('canción')
  })

  it('a file: its name marked on any part, its type and size', async () => {
    await withRouter(
      <main>
        <SearchResults
          kind="files"
          results={[result({ body: null, file_id: 'f1', file_name: 'Contrato-Final.pdf', file_kind: 'file', mime_type: 'application/pdf', size_bytes: 2048 })]}
          state="ready"
          {...base}
          words={['trato']}
        />
      </main>,
    )
    const link = await screen.findByRole('link')
    expect(link.querySelector('mark')).toHaveTextContent('trato')
    expect(link).toHaveTextContent(/PDF · 2 kB/)
  })

  it('one line for each state, and more results on a press', async () => {
    const onMore = vi.fn()
    const onRetry = vi.fn()
    const { rerender } = render(<SearchResults kind="messages" results={[]} state="hint" {...base} />)
    expect(screen.getByText('Escribe al menos 2 letras.')).toBeInTheDocument()
    rerender(<SearchResults kind="messages" results={[]} state="ready" {...base} />)
    expect(screen.getByText('Nada encontrado.')).toBeInTheDocument()
    rerender(<SearchResults kind="messages" results={[]} state="error" {...base} onRetry={onRetry} />)
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalled()
    await withRouter(<main><SearchResults kind="messages" results={[result()]} state="ready" {...base} hasMore onMore={onMore} /></main>)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver más resultados' }))
    expect(onMore).toHaveBeenCalled()
  })
})
