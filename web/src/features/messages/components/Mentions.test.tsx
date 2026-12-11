import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { Composer } from './Composer.tsx'
import { MessageRow } from './MessageRow.tsx'

const people = [
  { id: 'b', name: 'Beto Gómez', username: 'beto', avatarUrl: null },
  { id: 'c', name: 'Caro', username: 'caro', avatarUrl: null },
]
const props = { channelName: 'general', initialDraft: '', onDraftChange: () => {}, onSend: () => {} }

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
})

describe('the @ list', () => {
  it('asks for the members on the first @', async () => {
    const onWantMentions = vi.fn()
    render(<Composer {...props} mentionables={null} onWantMentions={onWantMentions} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Escribe un mensaje' }), 'hola @')
    expect(onWantMentions).toHaveBeenCalled()
  })
  it('filters as I type; ↓ and Enter choose, without sending', async () => {
    const onSend = vi.fn()
    render(<Composer {...props} onSend={onSend} mentionables={people} />)
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    await userEvent.type(field, 'hola @')
    const list = await screen.findByRole('listbox', { name: 'Personas para mencionar' })
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(field).toHaveAttribute('aria-controls', list.id)
    await userEvent.type(field, '{ArrowDown}')
    expect(screen.getByRole('option', { name: /Caro/ })).toHaveAttribute('aria-selected', 'true')
    expect(field.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: /Caro/ }).id)
    await userEvent.type(field, '{Enter}')
    expect(field).toHaveValue('hola @caro ')
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
  it('Escape closes it; a press chooses', async () => {
    render(<Composer {...props} mentionables={people} />)
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    await userEvent.type(field, '@go')
    await screen.findByRole('listbox')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await userEvent.type(field, '{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await userEvent.clear(field)
    await userEvent.type(field, 'y @')
    await userEvent.click(await screen.findByRole('option', { name: /Beto/ }))
    expect(field).toHaveValue('y @beto ')
  })
})

describe('chips', () => {
  const message = { id: 'm', channel_id: 'c', author_id: 'b', body: 'Hola @ana y @beto, no @caro', reply_to_id: null, created_at: new Date().toISOString(), edited_at: null, deleted_at: null, attachments: [], mentions: ['a', 'b'] }
  it('mine is ember; another is a quiet chip; a name the message does not mention stays text', () => {
    const kind = (username: string, mentions: string[]) => {
      const id = { ana: 'a', beto: 'b', caro: 'c' }[username]
      if (!id || !mentions.includes(id)) return null
      return id === 'a' ? ('self' as const) : ('other' as const)
    }
    render(
      <ul>
        <MessageRow message={message} startsRun author={{ name: 'Beto', avatarUrl: null, former: false, areas: '' }} time="10:00" onRetry={() => {}} onDiscard={() => {}} mentionKind={kind} />
      </ul>,
    )
    expect(screen.getByText('@ana')).toHaveClass('bg-attention')
    expect(screen.getByText('@beto')).toHaveClass('bg-surface-selected')
    expect(screen.getByText(/no @caro/)).toBeInTheDocument()
  })
})
