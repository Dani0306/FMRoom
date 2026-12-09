import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AvatarPicker } from './AvatarPicker.tsx'
import { ProfileForm } from './ProfileForm.tsx'

type FormProps = ComponentProps<typeof ProfileForm>

function setup(submit: FormProps['onSubmit'] = async () => null) {
  const checkUsername = vi.fn<FormProps['checkUsername']>(async (name) => name !== 'beto')
  const onSubmit = vi.fn<FormProps['onSubmit']>(submit)
  render(<ProfileForm displayName="Caro" username="caro" checkUsername={checkUsername} onSubmit={onSubmit} />)
  return {
    checkUsername,
    onSubmit,
    name: screen.getByLabelText('Tu nombre'),
    username: screen.getByLabelText('Nombre de usuario'),
    save: screen.getByRole('button', { name: 'Guardar cambios' }),
  }
}

describe('ProfileForm', () => {
  it('starts from the profile, with nothing to save', () => {
    const { name, username, save } = setup()
    expect(name).toHaveValue('Caro')
    expect(username).toHaveValue('caro')
    expect(save).toBeDisabled()
  })

  it('does not ask the server about my own username', async () => {
    const { username, checkUsername } = setup()
    await userEvent.type(username, 'x')
    await userEvent.type(username, '{Backspace}')
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(checkUsername).not.toHaveBeenCalledWith('caro')
  })

  it('saves a changed name and says so', async () => {
    const { name, save, onSubmit } = setup()
    await userEvent.clear(name)
    await userEvent.type(name, '  Caro Díaz ')
    await userEvent.click(save)
    expect(onSubmit).toHaveBeenCalledWith({ displayName: 'Caro Díaz', username: 'caro' })
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument()
  })

  it('refuses a taken username before sending', async () => {
    const { username, save, onSubmit } = setup()
    await userEvent.clear(username)
    await userEvent.type(username, 'beto')
    expect(await screen.findByText('Ya está en uso. Prueba con otro.')).toBeInTheDocument()
    await userEvent.click(save)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(username).toHaveFocus()
  })

  it('marks a username taken in the meantime', async () => {
    const { username, save } = setup(async () => 'taken')
    await userEvent.clear(username)
    await userEvent.type(username, 'carolina')
    await screen.findByText('Disponible.')
    await userEvent.click(save)
    expect(await screen.findByText('Ya está en uso. Prueba con otro.')).toBeInTheDocument()
  })

  it('says when there is no connection', async () => {
    const { name, save } = setup(async () => 'network')
    await userEvent.type(name, 'x')
    await userEvent.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
  })
})

describe('AvatarPicker', () => {
  const props = { name: 'Caro', busy: false, error: null, onPick: () => {}, onRemove: () => {} }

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
