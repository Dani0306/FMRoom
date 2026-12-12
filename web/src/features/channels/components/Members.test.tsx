import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ChannelRights, MemberRow } from '../members.ts'
import { AddPeople } from './AddPeople.tsx'
import { ArchiveDialog } from './ArchiveDialog.tsx'
import { ChannelSettingsForm } from './ChannelSettingsForm.tsx'
import { MembersPanel } from './MembersPanel.tsx'

const members: MemberRow[] = [
  { id: 'a', name: 'Ana', username: 'ana', areas: 'Marketing · Diseño', avatarUrl: null, role: 'admin', isMe: true },
  { id: 'b', name: 'Beto', username: 'beto', areas: '', avatarUrl: null, role: 'member', isMe: false },
]
const admin: ChannelRights = { canAdd: true, canManage: true, canEdit: true, canLeave: true, lastAdmin: false }
const member: ChannelRights = { canAdd: false, canManage: false, canEdit: false, canLeave: true, lastAdmin: false }
const handlers = { onAddPeople: () => {}, onMessage: () => {}, onSetRole: () => {}, onRemove: () => {}, onLeave: () => {} }

describe('MembersPanel', () => {
  it('lists the members with their role, and marks me', () => {
    render(<MembersPanel members={members} loading={false} rights={member} busy={false} {...handlers} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('AnaTúAdministrador@anaMarketing · Diseño')
    expect(rows[1]).toHaveTextContent('Beto@beto')
  })

  it('a member of a private channel has no Add control, and may only write to others', async () => {
    const onMessage = vi.fn()
    render(<MembersPanel members={members} loading={false} rights={member} busy={false} {...handlers} onMessage={onMessage} />)
    expect(screen.queryByRole('button', { name: 'Agregar personas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Acciones para Ana' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Acciones para Beto' }))
    const menu = within(await screen.findByRole('menu'))
    expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Enviar mensaje'])
    await userEvent.click(menu.getByRole('menuitem', { name: 'Enviar mensaje' }))
    expect(onMessage).toHaveBeenCalledWith(members[1])
  })

  it('an admin changes a role and removes someone, never on their own row', async () => {
    const onSetRole = vi.fn()
    const onRemove = vi.fn()
    render(<MembersPanel members={members} loading={false} rights={admin} busy={false} {...handlers} onSetRole={onSetRole} onRemove={onRemove} />)
    expect(screen.queryByRole('button', { name: 'Acciones para Ana' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Acciones para Beto' }))
    await userEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Hacer administrador' }))
    expect(onSetRole).toHaveBeenCalledWith(members[1], 'admin')
    await userEvent.click(screen.getByRole('button', { name: 'Acciones para Beto' }))
    await userEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Quitar del canal' }))
    expect(onRemove).toHaveBeenCalledWith(members[1])
  })

  it('the last admin cannot leave, and is told why', () => {
    render(<MembersPanel members={members} loading={false} rights={{ ...admin, lastAdmin: true }} busy={false} {...handlers} />)
    expect(screen.getByRole('button', { name: 'Salir del canal' })).toBeDisabled()
    expect(screen.getByText('Eres el único administrador. Nombra a otro antes de salir.')).toBeInTheDocument()
  })
})

describe('AddPeople', () => {
  const candidates = [
    { id: 'c', name: 'Caro', username: 'caro', avatarUrl: null },
    { id: 'd', name: 'Dámaso', username: 'dama', avatarUrl: null },
  ]
  it('filters without accents and adds the one pressed', async () => {
    const onAdd = vi.fn()
    render(<AddPeople candidates={candidates} addingId={null} onAdd={onAdd} onDone={() => {}} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar personas' }), 'damaso')
    expect(screen.queryByText('Caro')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Agregar a Dámaso' }))
    expect(onAdd).toHaveBeenCalledWith(candidates[1])
  })
  it('says when everyone is already in', () => {
    render(<AddPeople candidates={[]} addingId={null} onAdd={() => {}} onDone={() => {}} />)
    expect(screen.getByText('No hay miembros disponibles para agregar.')).toBeInTheDocument()
  })
})

describe('ChannelSettingsForm', () => {
  function setup(save = vi.fn(async () => null)) {
    const checkName = vi.fn(async (name: string) => name.toLowerCase() !== 'general')
    render(<ChannelSettingsForm name="ensayos" topic={null} kind="public" archived={false} checkName={checkName} onSave={save} onArchive={() => {}} />)
    return { save, checkName, saveButton: screen.getByRole('button', { name: 'Guardar cambios' }), name: screen.getByLabelText('Nombre') }
  }
  it('has nothing to save until something changes, and keeps its own name without asking', async () => {
    const { saveButton, checkName, name } = setup()
    expect(saveButton).toBeDisabled()
    await userEvent.type(name, ' ')
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(checkName).not.toHaveBeenCalledWith('ensayos')
  })
  it('refuses a public name already taken', async () => {
    const { save, saveButton, name } = setup()
    await userEvent.clear(name)
    await userEvent.type(name, 'General')
    expect(await screen.findByText('Ese nombre ya existe.')).toBeInTheDocument()
    await userEvent.click(saveButton)
    expect(save).not.toHaveBeenCalled()
  })
  it('switches to private and saves', async () => {
    const { save, saveButton } = setup()
    await userEvent.click(screen.getByRole('radio', { name: 'Privado' }))
    await userEvent.click(saveButton)
    expect(save).toHaveBeenCalledWith({ name: 'ensayos', topic: null, kind: 'private' })
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument()
  })
})

describe('ArchiveDialog', () => {
  it('names the channel and what happens', async () => {
    const onConfirm = vi.fn()
    render(<ArchiveDialog name="ensayos" open pending={false} onConfirm={onConfirm} onCancel={() => {}} />)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('¿Archivar ensayos?')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archivar' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})
