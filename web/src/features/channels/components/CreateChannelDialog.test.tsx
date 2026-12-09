import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, type ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CreateChannelDialog } from './CreateChannelDialog.tsx'

type Props = ComponentProps<typeof CreateChannelDialog>

function setup({ taken = ['general'], create }: { taken?: string[]; create?: Props['onCreate'] } = {}) {
  const checkName = vi.fn<Props['checkName']>(async (name) => !taken.includes(name.toLowerCase()))
  const onCreate = vi.fn<Props['onCreate']>(create ?? (async () => null))
  const onOpenChange = vi.fn()
  render(<CreateChannelDialog open onOpenChange={onOpenChange} checkName={checkName} onCreate={onCreate} returnFocus={createRef()} />)
  return {
    checkName,
    onCreate,
    onOpenChange,
    name: () => screen.getByLabelText('Nombre'),
    topic: () => screen.getByLabelText('Tema (opcional)'),
    submit: () => screen.getByRole('button', { name: 'Crear canal' }),
  }
}

describe('CreateChannelDialog', () => {
  it('starts public, in the name field, and says what public means', async () => {
    const { name } = setup()
    await waitFor(() => expect(name()).toHaveFocus())
    expect(screen.getByRole('radio', { name: 'Público' })).toBeChecked()
    expect(screen.getByText('Cualquiera en FMR puede verlo y unirse.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Privado' }))
    expect(screen.getByText('Solo lo ven las personas que agregues.')).toBeInTheDocument()
  })

  it('asks for a name before sending', async () => {
    const { submit, onCreate } = setup()
    await userEvent.click(submit())
    expect(screen.getByText('Escribe un nombre.')).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('refuses a taken public name before sending; private may repeat it', async () => {
    const { name, submit, onCreate } = setup()
    await userEvent.type(name(), 'General')
    expect(await screen.findByText('Ese nombre ya existe.')).toBeInTheDocument()
    await userEvent.click(submit())
    expect(onCreate).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('radio', { name: 'Privado' }))
    expect(screen.queryByText('Ese nombre ya existe.')).not.toBeInTheDocument()
    await userEvent.click(submit())
    expect(onCreate).toHaveBeenCalledWith({ name: 'General', topic: null, kind: 'private' })
  })

  it('sends the trimmed name and topic once the public name is known to be free', async () => {
    const { name, topic, submit, onCreate } = setup()
    await userEvent.type(name(), '  Lanzamientos ')
    await userEvent.type(topic(), ' Fechas y portadas ')
    await waitFor(() => expect(screen.queryByText('Comprobando…')).not.toBeInTheDocument())
    await userEvent.click(submit())
    expect(onCreate).toHaveBeenCalledWith({ name: 'Lanzamientos', topic: 'Fechas y portadas', kind: 'public' })
  })

  it('marks a name taken in the meantime on the field', async () => {
    const { name, submit } = setup({ create: async () => 'taken' })
    await userEvent.type(name(), 'Nuevo')
    await waitFor(() => expect(screen.queryByText('Comprobando…')).not.toBeInTheDocument())
    await userEvent.click(submit())
    expect(await screen.findByText('Ese nombre ya existe.')).toBeInTheDocument()
    expect(name()).toHaveFocus()
  })

  it('says when there is no connection, and keeps what was typed', async () => {
    const { name, submit } = setup({ create: async () => 'network' })
    await userEvent.click(screen.getByRole('radio', { name: 'Privado' }))
    await userEvent.type(name(), 'Contratos')
    await userEvent.click(submit())
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
    expect(name()).toHaveValue('Contratos')
  })

  it('Cancelar closes it', async () => {
    const { onOpenChange } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
