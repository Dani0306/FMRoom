import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PersonRow } from '../people.ts'
import { PeopleList } from './PeopleList.tsx'
import { RemoveDialog } from './RemoveDialog.tsx'

const row = (over: Partial<PersonRow>): PersonRow => ({
  id: 'x',
  email: 'x@fmroom.test',
  username: 'x',
  display_name: 'X',
  avatar_path: null,
  avatarUrl: null,
  founder: false,
  role: 'member',
  status: 'active',
  areas: [],
  ...over,
})

const people = [
  row({ id: 'me', display_name: 'Ana', username: 'ana', role: 'admin' }),
  row({ id: 'b', display_name: 'Beto', username: 'beto' }),
  row({ id: 'i', display_name: 'Dana', username: 'dana', email: 'dana@users.fmroom.invalid', status: 'invited' }),
  row({ id: 'r', display_name: 'Rita', username: 'rita', status: 'removed' }),
]

describe('PeopleList', () => {
  it('shows each person with their role and status, and marks me', () => {
    render(<PeopleList people={people} meId="me" onAction={() => {}} />)
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('AnaTúAdministrador'),
      expect.stringContaining('Beto'),
      expect.stringContaining('DanaEsperando primer ingreso@dana'),
      expect.stringContaining('RitaEliminado'),
    ])
  })

  it('shows usernames and never the hidden sign-in address (032)', () => {
    render(<PeopleList people={people} meId="me" onAction={() => {}} />)
    expect(screen.getByText('@dana')).toBeInTheDocument()
    expect(screen.queryByText(/users\.fmroom\.invalid/)).not.toBeInTheDocument()
  })

  it('has no menu for a removed person', () => {
    render(<PeopleList people={people} meId="me" onAction={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Acciones para Rita' })).not.toBeInTheDocument()
  })

  it('offers Remove for someone else, and hands the choice over', async () => {
    const onAction = vi.fn()
    render(<PeopleList people={people} meId="me" onAction={onAction} />)
    await userEvent.click(screen.getByRole('button', { name: 'Acciones para Beto' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Hacer administrador' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Cambiar usuario' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Restablecer contraseña' })).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Eliminar de FMRoom' }))
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }), 'remove')
  })

  it('has no Remove nor Reset password on my own row', async () => {
    render(<PeopleList people={people} meId="me" onAction={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Acciones para Ana' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Hacer miembro' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Eliminar de FMRoom' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Restablecer contraseña' })).not.toBeInTheDocument()
  })
})

describe('RemoveDialog', () => {
  it('names the person and what happens', async () => {
    const onConfirm = vi.fn()
    render(<RemoveDialog name="Beto" pending={false} error={null} onConfirm={onConfirm} onCancel={() => {}} />)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('¿Eliminar a Beto de FMRoom?')).toBeInTheDocument()
    expect(within(dialog).getByText(/Perderá el acceso al instante/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar a Beto' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('shows why it failed', async () => {
    render(<RemoveDialog name="Beto" pending={false} error="FMRoom necesita al menos un administrador." onConfirm={() => {}} onCancel={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('FMRoom necesita al menos un administrador.')
  })

  it('is closed with no name', () => {
    render(<RemoveDialog name={null} pending={false} error={null} onConfirm={() => {}} onCancel={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
