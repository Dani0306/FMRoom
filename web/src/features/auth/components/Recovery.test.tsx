import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { NewPasswordErrorKind, RecoveryRequestResult } from '../api.ts'
import { ForgotPasswordForm } from './ForgotPasswordForm.tsx'
import { ResetPasswordForm } from './ResetPasswordForm.tsx'

describe('ForgotPasswordForm', () => {
  function setup(answer: RecoveryRequestResult = 'sent') {
    const onSubmit = vi.fn(async (_email: string) => answer)
    render(<ForgotPasswordForm onSubmit={onSubmit} />)
    return { onSubmit, email: screen.getByLabelText('Correo'), button: screen.getByRole('button', { name: 'Enviar enlace' }) }
  }

  it('asks for an email before sending anything', async () => {
    const { onSubmit, email, button } = setup()
    await userEvent.click(button)
    expect(screen.getByText('Escribe tu correo.')).toBeInTheDocument()
    expect(email).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('sends the trimmed email and answers with the neutral message', async () => {
    const { onSubmit, email, button } = setup()
    await userEvent.type(email, '  caro@fmroom.test ')
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledWith('caro@fmroom.test')
    expect(await screen.findByText('Si ese correo tiene cuenta en FMRoom, te enviamos un enlace. Vale 24 horas.')).toBeInTheDocument()
  })

  it('says when there is no connection', async () => {
    const { email, button } = setup('network')
    await userEvent.type(email, 'caro@fmroom.test')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
  })

  it('is busy while sending', async () => {
    let finish: (value: RecoveryRequestResult) => void = () => {}
    const onSubmit = vi.fn(() => new Promise<RecoveryRequestResult>((resolve) => (finish = resolve)))
    render(<ForgotPasswordForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Correo'), 'caro@fmroom.test')
    const button = screen.getByRole('button', { name: 'Enviar enlace' })
    await userEvent.click(button)
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    finish('sent')
    await screen.findByText(/Si ese correo/)
    expect(button).toBeEnabled()
  })
})

describe('ResetPasswordForm', () => {
  function setup(answer: NewPasswordErrorKind | null = null) {
    const onSubmit = vi.fn(async (_password: string) => answer)
    render(<ResetPasswordForm onSubmit={onSubmit} />)
    return {
      onSubmit,
      password: screen.getByLabelText('Contraseña nueva'),
      button: screen.getByRole('button', { name: 'Guardar contraseña' }),
    }
  }

  it('refuses a password under 8 characters before sending', async () => {
    const { onSubmit, password, button } = setup()
    await userEvent.type(password, 'short')
    await userEvent.click(button)
    expect(screen.getByText('Usa al menos 8 caracteres.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('sends a long enough password', async () => {
    const { onSubmit, password, button } = setup()
    await userEvent.type(password, 'long-enough')
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledWith('long-enough')
  })

  it.each([
    ['same', 'Elige una contraseña distinta a la anterior.'],
    ['weak', 'Esa contraseña es muy débil. Elige otra.'],
    ['network', 'No hay conexión.'],
  ] as const)('says why a %s password was refused', async (kind, message) => {
    const { password, button } = setup(kind)
    await userEvent.type(password, 'long-enough')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})
