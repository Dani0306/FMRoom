import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { LoginForm } from './LoginForm.tsx'

type OnSubmit = ComponentProps<typeof LoginForm>['onSubmit']

function setup(impl: OnSubmit = async () => null) {
  const onSubmit = vi.fn<OnSubmit>(impl)
  render(<LoginForm onSubmit={onSubmit} />)
  return {
    onSubmit,
    username: screen.getByLabelText('Usuario'),
    password: screen.getByLabelText('Contraseña'),
    button: screen.getByRole('button', { name: 'Entrar' }),
  }
}

describe('LoginForm', () => {
  it('sends the trimmed username and the password', async () => {
    const { onSubmit, username, password, button } = setup()
    await userEvent.type(username, '  beto ')
    await userEvent.type(password, 'secret')
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledWith({ username: 'beto', password: 'secret' })
  })

  it('asks the browser for a saved username, not an email', () => {
    const { username } = setup()
    expect(username).toHaveAttribute('autocomplete', 'username')
    expect(username).not.toHaveAttribute('type', 'email')
  })

  it('says why on arrival after an admin reset the password', () => {
    render(<LoginForm onSubmit={async () => null} initialError="reset" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Un administrador restableció tu contraseña.')
  })

  it('asks for what is missing and sends nothing', async () => {
    const { onSubmit, button, username } = setup()
    await userEvent.click(button)
    expect(screen.getByText('Escribe tu usuario.')).toBeInTheDocument()
    expect(screen.getByText('Escribe tu contraseña.')).toBeInTheDocument()
    expect(username).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('shows one message for a wrong pair, never which field, and clears the password', async () => {
    const { username, password, button } = setup(async () => 'invalid')
    await userEvent.type(username, 'beto')
    await userEvent.type(password, 'wrong')
    await userEvent.click(button)

    expect(await screen.findByRole('alert')).toHaveTextContent('El usuario o la contraseña no son correctos.')
    expect(username).toHaveValue('beto')
    expect(username).not.toHaveAttribute('aria-invalid')
    expect(password).toHaveValue('')
    expect(password).toHaveFocus()
  })

  it('says when there is no connection', async () => {
    const { username, password, button } = setup(async () => 'network')
    await userEvent.type(username, 'beto')
    await userEvent.type(password, 'secret')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
    expect(password).toHaveValue('secret')
  })

  it('is busy while sending and cannot send twice', async () => {
    let finish: (value: null) => void = () => {}
    const { onSubmit, username, password, button } = setup(() => new Promise<null>((resolve) => (finish = resolve)))
    await userEvent.type(username, 'beto')
    await userEvent.type(password, 'secret')
    await userEvent.click(button)

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    // FMR's record turns while signing in, and says so to screen readers.
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
    expect(document.querySelector('img[data-spinning]')).not.toBeNull()
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledOnce()

    finish(null)
    await vi.waitFor(() => expect(button).toBeEnabled())
    expect(document.querySelector('img[data-spinning]')).toBeNull()
  })
})
