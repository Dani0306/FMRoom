import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PersonCard } from './PersonCard.tsx'

const base = {
  open: true,
  onOpenChange: () => {},
  person: { id: '22222222-2222-4222-8222-222222222222', name: 'Beto', username: 'beto', avatarUrl: null, removed: false, areas: ['Marketing', 'Diseño'] },
  canMessage: true,
  pending: false,
  onMessage: () => {},
  returnFocus: createRef<HTMLElement>(),
}

describe('PersonCard', () => {
  it('shows who it is, with one action: a direct message', async () => {
    const onMessage = vi.fn()
    render(<PersonCard {...base} onMessage={onMessage} />)
    expect(screen.getByRole('dialog', { name: 'Beto' })).toHaveTextContent('@beto')
    const areas = screen.getByRole('list', { name: 'Áreas' })
    expect(within(areas).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Marketing', 'Diseño'])
    await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))
    expect(onMessage).toHaveBeenCalledOnce()
  })

  it('for someone who left FMRoom with no conversation: says so, and offers nothing', () => {
    render(<PersonCard {...base} person={{ ...base.person, removed: true }} canMessage={false} />)
    expect(screen.getByText('Antiguo miembro')).toBeInTheDocument()
    expect(screen.getByText('Ya no está en FMRoom.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar mensaje' })).not.toBeInTheDocument()
  })
})
