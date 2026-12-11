import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api.ts'
import { toListItems } from '../group.ts'
import { Composer } from './Composer.tsx'
import { MessageList } from './MessageList.tsx'
import { MessageRow } from './MessageRow.tsx'

const message = (over: Partial<Message> & { state?: 'sending' | 'failed' }): Message & { state?: 'sending' | 'failed' } => ({
  id: 'm',
  channel_id: 'c',
  author_id: 'ana',
  body: 'hola',
  reply_to_id: null,
  created_at: new Date().toISOString(),
  edited_at: null,
  deleted_at: null,
  attachments: [],
  mentions: [],
  ...over,
})
const author = { name: 'Ana', avatarUrl: null, former: false, areas: '' }
const row = { startsRun: true, author, time: '10:00', onRetry: () => {}, onDiscard: () => {} }

function inList(node: React.ReactNode) {
  return render(<ul>{node}</ul>)
}

describe('MessageRow', () => {
  it('shows the author, the time and the text; links are links and nothing else is markup', () => {
    inList(<MessageRow {...row} message={message({ body: 'mira https://forestmr.com y <b>hola</b>' })} />)
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('10:00')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'https://forestmr.com' })).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(/<b>hola<\/b>/)).toBeInTheDocument()
  })

  it('shows the author\'s areas beside the name, at the start of a run only (036)', () => {
    const inAreas = { ...author, areas: 'Marketing · Diseño' }
    const { unmount } = inList(<MessageRow {...row} author={inAreas} message={message({})} />)
    expect(screen.getByText('Marketing · Diseño')).toBeInTheDocument()
    unmount()
    inList(<MessageRow {...row} startsRun={false} author={inAreas} message={message({})} />)
    expect(screen.queryByText('Marketing · Diseño')).not.toBeInTheDocument()
  })

  it('while sending, it says so to a screen reader', () => {
    inList(<MessageRow {...row} message={message({ state: 'sending' })} />)
    expect(screen.getByText('Enviando…')).toBeInTheDocument()
  })

  it('not sent: says so in words and offers Retry and Discard', async () => {
    const onRetry = vi.fn()
    const onDiscard = vi.fn()
    inList(<MessageRow {...row} message={message({ id: 'x', state: 'failed' })} onRetry={onRetry} onDiscard={onDiscard} />)
    expect(screen.getByText('No enviado')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onRetry).toHaveBeenCalledWith('x')
    expect(onDiscard).toHaveBeenCalledWith('x')
  })

  it('a deleted message reads as deleted; a former member keeps their name, marked', () => {
    inList(<MessageRow {...row} author={{ ...author, former: true }} message={message({ deleted_at: new Date().toISOString(), body: '' })} />)
    expect(screen.getByText('Mensaje eliminado')).toBeInTheDocument()
    expect(screen.getByText('Antiguo miembro')).toBeInTheDocument()
  })
})

describe('Composer', () => {
  const props = { channelName: 'general', initialDraft: '', onDraftChange: () => {}, onSend: () => {} }

  it('with a keyboard, Enter sends and Shift+Enter breaks the line', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
    const onSend = vi.fn()
    render(<Composer {...props} onSend={onSend} />)
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    await userEvent.type(field, 'uno{Shift>}{Enter}{/Shift}dos')
    expect(onSend).not.toHaveBeenCalled()
    await userEvent.type(field, '{Enter}')
    expect(onSend).toHaveBeenCalledWith('uno\ndos')
    expect(field).toHaveValue('')
  })

  it('on a phone, Enter breaks the line and the button sends', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })
    const onSend = vi.fn()
    render(<Composer {...props} onSend={onSend} />)
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    await userEvent.type(field, 'uno{Enter}dos')
    expect(onSend).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(onSend).toHaveBeenCalledWith('uno\ndos')
  })

  it('starts from the draft, keeps it as typed, and sends nothing empty', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
    const onDraftChange = vi.fn()
    const onSend = vi.fn()
    render(<Composer {...props} initialDraft="a medias" onDraftChange={onDraftChange} onSend={onSend} />)
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    expect(field).toHaveValue('a medias')
    await userEvent.type(field, '!')
    expect(onDraftChange).toHaveBeenLastCalledWith('a medias!')
    await userEvent.clear(field)
    await userEvent.type(field, '   {Enter}')
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled()
  })
})

describe('MessageRow actions', () => {
  it('a sent message has its "…", which says which message', async () => {
    const onActions = vi.fn()
    inList(<MessageRow {...row} message={message({ id: 'm9' })} onActions={onActions} />)
    const button = screen.getByRole('button', { name: 'Acciones del mensaje' })
    await userEvent.click(button)
    expect(onActions).toHaveBeenCalledWith('m9', button)
    expect(screen.getByRole('listitem')).toHaveAttribute('data-message-id', 'm9')
  })
  it('none while not sent, or once deleted', () => {
    inList(
      <>
        <MessageRow {...row} message={message({ id: 'a', state: 'failed' })} onActions={() => {}} />
        <MessageRow {...row} message={message({ id: 'b', deleted_at: new Date().toISOString(), body: '' })} onActions={() => {}} />
      </>,
    )
    expect(screen.queryByRole('button', { name: 'Acciones del mensaje' })).not.toBeInTheDocument()
  })
})

describe('a reply', () => {
  const quote = { id: 'o', author_id: 'beto', body: 'el original', created_at: new Date().toISOString(), deleted: false }
  const beto = { name: 'Beto', avatarUrl: null, former: false, areas: '' }
  it('shows its quote, which goes to the original', async () => {
    const onOpenQuote = vi.fn()
    inList(<MessageRow {...row} message={message({ reply_to_id: 'o', reply_to: quote, body: 'mi respuesta' })} quoteAuthor={beto} onOpenQuote={onOpenQuote} />)
    const button = screen.getByRole('button', { name: /^Ir al mensaje de Beto/ })
    expect(button).toHaveTextContent('el original')
    await userEvent.click(button)
    expect(onOpenQuote).toHaveBeenCalledWith('o')
  })
  it('a deleted original reads as deleted, and goes nowhere', () => {
    inList(<MessageRow {...row} message={message({ reply_to_id: 'o', reply_to: { ...quote, body: '', deleted: true } })} quoteAuthor={beto} onOpenQuote={() => {}} />)
    expect(screen.getByText('Mensaje original eliminado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Ir al mensaje/ })).not.toBeInTheDocument()
  })
  it('a message cached before M5 (no quote at all) draws as before', () => {
    const { reply_to: _none, ...old } = message({ body: 'antiguo' })
    inList(<MessageRow {...row} message={old} />)
    expect(screen.getByText('antiguo')).toBeInTheDocument()
  })
})

describe('Composer while replying', () => {
  it('shows what is answered, keeps the draft, and Escape or ✕ gives up', async () => {
    const onCancelReply = vi.fn()
    render(
      <Composer
        channelName="general"
        initialDraft="a medias"
        onDraftChange={() => {}}
        onSend={() => {}}
        replyingTo={{ id: 'o', name: 'Beto', body: 'el original' }}
        onCancelReply={onCancelReply}
      />,
    )
    expect(screen.getByText('Respondiendo a Beto')).toBeInTheDocument()
    expect(screen.getByText(/el original/)).toBeInTheDocument()
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    expect(field).toHaveFocus()
    expect(field).toHaveValue('a medias')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar respuesta' }))
    expect(onCancelReply).toHaveBeenCalledTimes(2)
  })
})

describe('Composer while editing', () => {
  const editing = { channelName: 'general', initialDraft: 'texto viejo', onDraftChange: () => {}, editing: true }
  it('holds the message, focused, says so, and saves with Enter', async () => {
    const onSend = vi.fn()
    render(<Composer {...editing} onSend={onSend} onCancelEdit={() => {}} />)
    const field = screen.getByRole('textbox', { name: 'Escribe un mensaje' })
    expect(field).toHaveValue('texto viejo')
    expect(field).toHaveFocus()
    expect(screen.getByText('Editando mensaje')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    await userEvent.type(field, ' nuevo{Enter}')
    expect(onSend).toHaveBeenCalledWith('texto viejo nuevo')
  })
  it('Escape or Cancelar gives up; an empty edit cannot be saved', async () => {
    const onCancelEdit = vi.fn()
    render(<Composer {...editing} onSend={() => {}} onCancelEdit={onCancelEdit} />)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancelEdit).toHaveBeenCalledTimes(2)
    await userEvent.clear(screen.getByRole('textbox', { name: 'Escribe un mensaje' }))
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })
})

describe('Composer in a direct message', () => {
  it('is addressed to the person', () => {
    render(<Composer channelName="Beto" toPerson initialDraft="" onDraftChange={() => {}} onSend={() => {}} />)
    expect(screen.getByPlaceholderText('Escribe a Beto')).toBeInTheDocument()
  })
})

describe('MessageList', () => {
  const base = {
    channelName: 'general',
    loading: false,
    myId: 'ana',
    authorOf: () => author,
    hasOlder: false,
    loadingOlder: false,
    onLoadOlder: () => {},
    onRetry: () => {},
    onDiscard: () => {},
  }
  beforeAll(() => {
    globalThis.IntersectionObserver = class {
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver
  })

  it("another person's name opens their card; mine is plain text", async () => {
    const onOpenPerson = vi.fn()
    const authorOf = (id: string | null) => ({ name: id === 'ana' ? 'Ana' : 'Beto', avatarUrl: null, former: false, areas: '' })
    render(
      <MessageList
        {...base}
        authorOf={authorOf}
        onOpenPerson={onOpenPerson}
        items={toListItems([message({ id: '1', author_id: 'beto' }), message({ id: '2', author_id: 'ana', body: 'mío' })])}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Ana' })).not.toBeInTheDocument()
    const name = screen.getByRole('button', { name: 'Beto' })
    await userEvent.click(name)
    expect(onOpenPerson).toHaveBeenCalledWith('beto', name)
  })

  it('tells the page its newest stored message is on screen (O1); "Nuevos" reads as a line', () => {
    const onSeenNewest = vi.fn()
    render(
      <MessageList
        {...base}
        onSeenNewest={onSeenNewest}
        items={[
          ...toListItems([message({ id: '1', author_id: 'beto' }), message({ id: '2', author_id: 'beto' })], new Set(), { after: '2000-01-01T00:00:00.000Z', until: '2100-01-01T00:00:00.000Z', myId: 'ana' }),
          ...toListItems([message({ id: '3', state: 'sending' })]).filter((item) => item.kind === 'message'),
        ]}
      />,
    )
    expect(onSeenNewest).toHaveBeenCalledWith(expect.objectContaining({ id: '2' }))
    expect(screen.getByText('Nuevos')).toBeInTheDocument()
  })

  it('says there is nothing yet, in one line', () => {
    render(<MessageList {...base} items={[]} />)
    expect(screen.getByText('Aún no hay mensajes. Escribe algo.')).toBeInTheDocument()
  })

  it('shows a day separator and the messages, under the list name', () => {
    render(<MessageList {...base} items={toListItems([message({ id: '1' }), message({ id: '2', body: 'segundo' })])} />)
    const log = screen.getByRole('log', { name: 'Mensajes de general' })
    expect(within(log).getByText('Hoy')).toBeInTheDocument()
    expect(within(log).getByText('segundo')).toBeInTheDocument()
  })

  it('offers "Mensajes nuevos" when someone writes while I am reading further up', () => {
    const { rerender } = render(<MessageList {...base} items={toListItems([message({ id: '1', author_id: 'beto' })])} />)
    const log = screen.getByRole('log')
    // Scrolled away from the bottom (jsdom has no layout: say so by hand).
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(log, 'clientHeight', { configurable: true, value: 500 })
    log.scrollTop = 100
    log.dispatchEvent(new Event('scroll'))
    rerender(<MessageList {...base} items={toListItems([message({ id: '1', author_id: 'beto' }), message({ id: '2', author_id: 'beto' })])} />)
    expect(screen.getByRole('button', { name: 'Mensajes nuevos' })).toBeInTheDocument()
  })
})
