import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Candidate } from './AddPeople.tsx'
import { StartDmDialog } from './StartDmDialog.tsx'

const people: Candidate[] = [
  { id: 'b', name: 'Beto Gómez', username: 'beto', avatarUrl: null },
  { id: 'c', name: 'Caro', username: 'caro', avatarUrl: null },
]
const base = { open: true, onOpenChange: () => {}, people, pendingId: null, onPick: () => {}, returnFocus: createRef<HTMLElement>() }

describe('StartDmDialog', () => {
  it('lists the people, the filter focused, and opens the one pressed', async () => {
    const onPick = vi.fn()
    render(<StartDmDialog {...base} onPick={onPick} />)
    expect(screen.getByRole('dialog', { name: 'Nuevo mensaje directo' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Buscar personas' })).toHaveFocus())
    await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje a Caro' }))
    expect(onPick).toHaveBeenCalledWith(people[1])
  })

  it('filters by name or username, ignoring accents and capitals', async () => {
    render(<StartDmDialog {...base} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar personas' }), 'GOMEZ')
    expect(screen.getByRole('button', { name: 'Enviar mensaje a Beto Gómez' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar mensaje a Caro' })).not.toBeInTheDocument()
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Buscar personas' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar personas' }), 'zzz')
    expect(screen.getByText('Nada coincide.')).toBeInTheDocument()
  })

  it('says so when there is nobody else', () => {
    render(<StartDmDialog {...base} people={[]} />)
    expect(screen.getByText('No hay nadie más en FMRoom.')).toBeInTheDocument()
  })

  it('while one opens, it is busy and the others wait', () => {
    render(<StartDmDialog {...base} pendingId="c" />)
    expect(screen.getByRole('button', { name: 'Enviar mensaje a Caro' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: 'Enviar mensaje a Beto Gómez' })).toBeDisabled()
  })
})
