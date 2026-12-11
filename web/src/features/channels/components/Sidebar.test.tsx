import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SidebarRow } from '../sidebar.ts'
import { ChannelHeader } from './ChannelHeader.tsx'
import { Sidebar } from './Sidebar.tsx'

/** Links need a router: render inside a one-route memory router. */
async function withRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => ui })
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/'] }) })
  render(<RouterProvider router={router} />)
  await router.load()
}

const row = (over: Partial<SidebarRow>): SidebarRow => ({
  id: 'x',
  name: 'x',
  kind: 'public',
  personId: null,
  unread: 0,
  mentions: 0,
  muted: false,
  ...over,
})

const channels = [row({ id: 'g', name: 'general' }), row({ id: 'p', name: 'producción' }), row({ id: 'd', name: 'direccion', kind: 'private' })]
const directMessages = [row({ id: 'dm', name: 'Beto Gómez', kind: 'dm', personId: 'beto' })]
const base = {
  channels,
  directMessages,
  loading: false,
  currentChannelId: 'p',
  currentPage: null,
  me: { id: '11111111-1111-4111-8111-111111111111', name: 'Ana', avatarUrl: null },
  avatarUrlOf: () => null,
  onCreateChannel: () => {},
  onStartDm: () => {},
}

describe('Sidebar', () => {
  it('lists channels, then direct messages, marks the current one and the private one', async () => {
    await withRouter(<Sidebar {...base} />)
    const channelList = screen.getByRole('region', { name: 'Canales' })
    expect(within(channelList).getAllByRole('link').map((link) => link.textContent)).toEqual(['general', 'producción', 'direccion, Privado'])
    expect(within(channelList).getByRole('link', { name: 'producción' })).toHaveAttribute('aria-current', 'page')
    expect(within(screen.getByRole('region', { name: 'Mensajes directos' })).getByRole('link', { name: 'Beto Gómez' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ana, Ajustes' })).toBeInTheDocument()
  })

  it('filters as you type, ignoring accents, and offers a message search', async () => {
    await withRouter(<Sidebar {...base} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'PRODUCC')
    expect(screen.getByRole('link', { name: 'producción' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'general' })).not.toBeInTheDocument()
    // With a conversation open, it carries it, for "Solo en #canal" (O5).
    expect(screen.getByRole('link', { name: 'Buscar «PRODUCC» en los mensajes' })).toHaveAttribute('href', '/search?q=PRODUCC&in=p')
  })

  it('with no conversation open, the message search carries only the words', async () => {
    await withRouter(<Sidebar {...base} currentChannelId={null} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'hola')
    expect(screen.getByRole('link', { name: 'Buscar «hola» en los mensajes' })).toHaveAttribute('href', '/search?q=hola')
  })

  it('says when nothing matches, and still offers the message search', async () => {
    await withRouter(<Sidebar {...base} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'zzz')
    expect(screen.getByText('Nada coincide.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Buscar «zzz» en los mensajes' })).toBeInTheDocument()
  })

  it('opens Crear canal from the + beside Canales, even with no channel', async () => {
    const onCreateChannel = vi.fn()
    await withRouter(<Sidebar {...base} channels={[]} directMessages={[]} onCreateChannel={onCreateChannel} />)
    await userEvent.click(screen.getByRole('button', { name: 'Crear canal' }))
    expect(onCreateChannel).toHaveBeenCalledOnce()
  })

  it('opens Nuevo mensaje directo from the + beside Mensajes directos, even with none yet', async () => {
    const onStartDm = vi.fn()
    await withRouter(<Sidebar {...base} directMessages={[]} onStartDm={onStartDm} />)
    const group = screen.getByRole('region', { name: 'Mensajes directos' })
    await userEvent.click(within(group).getByRole('button', { name: 'Nuevo mensaje directo' }))
    expect(onStartDm).toHaveBeenCalledOnce()
  })

  it('shows a skeleton only while nothing is cached', async () => {
    await withRouter(<Sidebar {...base} channels={[]} directMessages={[]} loading />)
    expect(screen.queryByRole('region', { name: 'Canales' })).not.toBeInTheDocument()
    expect(screen.queryByText('No estás en ningún canal.')).not.toBeInTheDocument()
  })

  it('with no channel at all: one line and one action', async () => {
    await withRouter(<Sidebar {...base} channels={[]} directMessages={[]} />)
    expect(screen.getByText('No estás en ningún canal.')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Explorar canales' })).toHaveLength(2)
  })
})

describe('ChannelHeader', () => {
  it('has a way back to the list, and reads a private channel as private', async () => {
    await withRouter(<ChannelHeader name="direccion" kind="private" topic="Solo dirección" />)
    expect(screen.getByRole('link', { name: 'Volver a tus canales' })).toHaveAttribute('href', '/channels')
    expect(screen.getByRole('heading', { level: 1, name: 'direccion' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Privado' })).toBeInTheDocument()
    expect(screen.getByText('Solo dirección')).toBeInTheDocument()
  })

  it('says how many are in a channel, as the button that opens the members', async () => {
    const onOpenMembers = vi.fn()
    await withRouter(<ChannelHeader name="general" kind="public" topic={null} memberCount={3} onOpenMembers={onOpenMembers} />)
    await userEvent.click(screen.getByRole('button', { name: '3 miembros' }))
    expect(onOpenMembers).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Ajustes del canal' })).not.toBeInTheDocument()
  })

  it('shows the settings button only when given one', async () => {
    await withRouter(<ChannelHeader name="general" kind="public" topic={null} memberCount={3} onOpenSettings={() => {}} />)
    expect(screen.getByRole('button', { name: 'Ajustes del canal' })).toBeInTheDocument()
  })

  it('has no member count for a direct message, and shows the person\'s username', async () => {
    await withRouter(<ChannelHeader name="Beto" kind="dm" topic={null} memberCount={2} personUsername="beto" />)
    expect(screen.queryByText('2 miembros')).not.toBeInTheDocument()
    expect(screen.getByText('@beto')).toBeInTheDocument()
    expect(screen.queryByText('Antiguo miembro')).not.toBeInTheDocument()
  })

  it('has a bell that names the level and hands itself to the opener (O3)', async () => {
    const onOpenNotify = vi.fn()
    await withRouter(<ChannelHeader name="general" kind="public" topic={null} memberCount={3} notify="mentions" onOpenNotify={onOpenNotify} />)
    const bell = screen.getByRole('button', { name: 'Notificaciones: Solo menciones' })
    expect(bell).toHaveAttribute('aria-haspopup', 'menu')
    await userEvent.click(bell)
    expect(onOpenNotify).toHaveBeenCalledWith(bell)
  })

  it('has a bell in a direct message too', async () => {
    await withRouter(<ChannelHeader name="Beto" kind="dm" topic={null} notify="none" onOpenNotify={() => {}} />)
    expect(screen.getByRole('button', { name: 'Notificaciones: Silenciado' })).toBeInTheDocument()
  })

  it('has no bell without a level (an archived channel)', async () => {
    await withRouter(<ChannelHeader name="general" kind="public" topic={null} onOpenNotify={() => {}} />)
    expect(screen.queryByRole('button', { name: /^Notificaciones/ })).not.toBeInTheDocument()
  })

  it('marks a direct message with someone who left FMRoom', async () => {
    await withRouter(<ChannelHeader name="Beto" kind="dm" topic={null} personUsername="beto" personRemoved />)
    expect(screen.getByText('Antiguo miembro')).toBeInTheDocument()
  })
})
