import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BrowseChannel } from '../api.ts'
import { BrowseList } from './BrowseList.tsx'

const rows: BrowseChannel[] = [
  { id: 'p', name: 'produccion', topic: 'Mezclas y masters', member_count: 2 },
  { id: 'e', name: 'eventos', topic: null, member_count: 1 },
]
const base = { channels: rows, loading: false, filtering: false, joiningId: null, onJoin: () => {} }

describe('BrowseList', () => {
  it('shows each channel with its topic and member count, in words', () => {
    render(<BrowseList {...base} />)
    expect(screen.getByText('produccion')).toBeInTheDocument()
    expect(screen.getByText('Mezclas y masters')).toBeInTheDocument()
    expect(screen.getByText('2 miembros')).toBeInTheDocument()
    expect(screen.getByText('1 miembro')).toBeInTheDocument()
  })

  it('joins the channel pressed, and says which while it works', async () => {
    const onJoin = vi.fn()
    const { rerender } = render(<BrowseList {...base} onJoin={onJoin} />)
    await userEvent.click(screen.getByRole('button', { name: 'Unirse a eventos' }))
    expect(onJoin).toHaveBeenCalledWith(rows[1])
    rerender(<BrowseList {...base} joiningId="e" onJoin={onJoin} />)
    expect(screen.getByRole('button', { name: 'Unirse a eventos' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: 'Unirse a produccion' })).toBeDisabled()
  })

  it('says when there is nothing to join, and when nothing matches', () => {
    const { rerender } = render(<BrowseList {...base} channels={[]} />)
    expect(screen.getByText('No hay canales para unirte.')).toBeInTheDocument()
    rerender(<BrowseList {...base} channels={[]} filtering />)
    expect(screen.getByText('Nada coincide.')).toBeInTheDocument()
  })

  it('shows only a skeleton while nothing is cached', () => {
    render(<BrowseList {...base} channels={[]} loading />)
    expect(screen.queryByText('No hay canales para unirte.')).not.toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})
