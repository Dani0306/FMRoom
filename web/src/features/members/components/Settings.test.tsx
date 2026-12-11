import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AvatarPicker } from './AvatarPicker.tsx'
import { ProfileForm } from './ProfileForm.tsx'

type FormProps = ComponentProps<typeof ProfileForm>

function setup(submit: FormProps['onSubmit'] = async () => null) {
  const onSubmit = vi.fn<FormProps['onSubmit']>(submit)
  render(<ProfileForm displayName="Caro" username="caro" onSubmit={onSubmit} />)
  return {
    onSubmit,
    name: screen.getByLabelText('Tu nombre'),
    save: screen.getByRole('button', { name: 'Guardar cambios' }),
  }
}

describe('ProfileForm', () => {
  it('starts from the profile, with nothing to save', () => {
    const { name, save } = setup()
    expect(name).toHaveValue('Caro')
    expect(save).toBeDisabled()
  })

  it('shows the username, which only an admin changes (032)', () => {
    setup()
    expect(screen.getByText('@caro')).toBeInTheDocument()
    expect(screen.getByText('Es con lo que entras a FMRoom. Solo un administrador puede cambiarlo.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Nombre de usuario' })).not.toBeInTheDocument()
  })

  it('saves a changed name and says so', async () => {
    const { name, save, onSubmit } = setup()
    await userEvent.clear(name)
    await userEvent.type(name, '  Caro Díaz ')
    await userEvent.click(save)
    expect(onSubmit).toHaveBeenCalledWith({ displayName: 'Caro Díaz' })
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument()
  })

  it('refuses an empty name before sending', async () => {
    const { name, save, onSubmit } = setup()
    await userEvent.clear(name)
    await userEvent.click(save)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Escribe un nombre.')).toBeInTheDocument()
  })

  it('says when there is no connection', async () => {
    const { name, save } = setup(async () => 'network')
    await userEvent.type(name, 'x')
    await userEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
  })
})

describe('AvatarPicker', () => {
  const props = { name: 'Caro', colorKey: '33333333-3333-4333-8333-333333333333', busy: false, error: null, onPick: () => {}, onRemove: () => {} }

  it('offers Remove only when there is a picture', () => {
    const { rerender } = render(<AvatarPicker {...props} src={null} />)
    expect(screen.queryByRole('button', { name: 'Quitar foto' })).not.toBeInTheDocument()
    rerender(<AvatarPicker {...props} src="https://example.test/a.webp" />)
    expect(screen.getByRole('button', { name: 'Quitar foto' })).toBeInTheDocument()
  })

  it('hands the chosen file over', async () => {
    const onPick = vi.fn()
    const { container } = render(<AvatarPicker {...props} src={null} onPick={onPick} />)
    const file = new File(['x'], 'face.png', { type: 'image/png' })
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview')
    globalThis.URL.revokeObjectURL = vi.fn()
    await userEvent.upload(container.querySelector('input[type=file]') as HTMLInputElement, file)
    expect(onPick).toHaveBeenCalledWith(file)
  })

  it('moves the focus to Change picture once the picture is removed', async () => {
    const onRemove = vi.fn()
    const { rerender } = render(<AvatarPicker {...props} src="https://example.test/a.webp" onRemove={onRemove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto' }))
    expect(onRemove).toHaveBeenCalledOnce()
    rerender(<AvatarPicker {...props} src={null} onRemove={onRemove} />)
    expect(screen.getByRole('button', { name: 'Cambiar foto' })).toHaveFocus()
  })

  it.each([
    ['unreadable', 'No se pudo leer esa imagen. Prueba con otra.'],
    ['failed', 'No se pudo subir la foto. Inténtalo de nuevo.'],
  ] as const)('says why a picture was not saved (%s)', (error, message) => {
    render(<AvatarPicker {...props} src={null} error={error} />)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })
})
