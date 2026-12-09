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
    email: screen.getByLabelText('Correo'),
    password: screen.getByLabelText('Contraseña'),
    button: screen.getByRole('button', { name: 'Entrar' }),
  }
}

describe('LoginForm', () => {
  it('sends the trimmed email and the password', async () => {
    const { onSubmit, email, password, button } = setup()
    await userEvent.type(email, '  beto@fmroom.test ')
    await userEvent.type(password, 'secret')
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledWith({ email: 'beto@fmroom.test', password: 'secret' })
  })

  it('asks for what is missing and sends nothing', async () => {
    const { onSubmit, button, email } = setup()
    await userEvent.click(button)
    expect(screen.getByText('Escribe tu correo.')).toBeInTheDocument()
    expect(screen.getByText('Escribe tu contraseña.')).toBeInTheDocument()
    expect(email).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('shows one message for a wrong pair, never which field, and clears the password', async () => {
    const { email, password, button } = setup(async () => 'invalid')
    await userEvent.type(email, 'beto@fmroom.test')
    await userEvent.type(password, 'wrong')
    await userEvent.click(button)

    expect(await screen.findByRole('alert')).toHaveTextContent('El correo o la contraseña no son correctos.')
    expect(email).toHaveValue('beto@fmroom.test')
    expect(email).not.toHaveAttribute('aria-invalid')
    expect(password).toHaveValue('')
    expect(password).toHaveFocus()
  })

  it('says when there is no connection', async () => {
    const { email, password, button } = setup(async () => 'network')
    await userEvent.type(email, 'beto@fmroom.test')
    await userEvent.type(password, 'secret')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
    expect(password).toHaveValue('secret')
  })

  it('is busy while sending and cannot send twice', async () => {
    let finish: (value: null) => void = () => {}
    const { onSubmit, email, password, button } = setup(() => new Promise<null>((resolve) => (finish = resolve)))
    await userEvent.type(email, 'beto@fmroom.test')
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
