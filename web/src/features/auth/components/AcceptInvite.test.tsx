import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AcceptInviteForm } from './AcceptInviteForm.tsx'
import { EmailLinkStart } from './EmailLinkStart.tsx'

type FormProps = ComponentProps<typeof AcceptInviteForm>

function setup({ taken = ['beto'], submit }: { taken?: string[]; submit?: FormProps['onSubmit'] } = {}) {
  const checkUsername = vi.fn<FormProps['checkUsername']>(async (name) => !taken.includes(name))
  const onSubmit = vi.fn<FormProps['onSubmit']>(submit ?? (async () => null))
  render(<AcceptInviteForm checkUsername={checkUsername} onSubmit={onSubmit} />)
  return {
    checkUsername,
    onSubmit,
    name: screen.getByLabelText('Tu nombre'),
    username: screen.getByLabelText('Nombre de usuario'),
    password: screen.getByLabelText('Contraseña'),
    button: screen.getByRole('button', { name: 'Entrar a FMRoom' }),
  }
}

describe('AcceptInviteForm', () => {
  it('says the rule at once for a malformed username, without asking the server', async () => {
    const { username, checkUsername } = setup()
    await userEvent.type(username, 'a b')
    expect(screen.getByText('De 3 a 20 letras minúsculas, números, puntos o guiones bajos.')).toBeInTheDocument()
    expect(username).toHaveAttribute('aria-invalid', 'true')
    expect(checkUsername).not.toHaveBeenCalled()
  })

  it('types in lowercase', async () => {
    const { username } = setup()
    await userEvent.type(username, 'Diego')
    expect(username).toHaveValue('diego')
  })

  it('checks availability after a pause: free, then taken', async () => {
    const { username } = setup()
    await userEvent.type(username, 'diego')
    expect(await screen.findByText('Disponible.')).toBeInTheDocument()
    await userEvent.clear(username)
    await userEvent.type(username, 'beto')
    expect(await screen.findByText('Ya está en uso. Prueba con otro.')).toBeInTheDocument()
    expect(username).toHaveAttribute('aria-invalid', 'true')
  })

  it('sends nothing until the name, a free username and a long enough password are there', async () => {
    const { onSubmit, name, username, password, button } = setup()
    await userEvent.click(button)
    expect(screen.getByText('Escribe tu nombre.')).toBeInTheDocument()

    await userEvent.type(name, 'Diego')
    await userEvent.type(username, 'diego')
    await screen.findByText('Disponible.')
    await userEvent.type(password, 'short')
    await userEvent.click(button)
    expect(screen.getByText('Usa al menos 8 caracteres.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await userEvent.type(password, '-enough')
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledWith({ displayName: 'Diego', username: 'diego', password: 'short-enough' })
  })

  it('a username taken in the meantime is marked on the field', async () => {
    const { name, username, password, button } = setup({ submit: async () => 'taken' })
    await userEvent.type(name, 'Diego')
    await userEvent.type(username, 'diego')
    await screen.findByText('Disponible.')
    await userEvent.type(password, 'long-enough')
    await userEvent.click(button)
    expect(await screen.findByText('Ya está en uso. Prueba con otro.')).toBeInTheDocument()
    expect(username).toHaveFocus()
  })
})

describe('EmailLinkStart', () => {
  it('verifies only on a press, and says when the link no longer works', async () => {
    const onAccept = vi.fn(async () => 'invalid' as const)
    render(
      <EmailLinkStart
        title="Te invitaron a FMRoom"
        intro="Acepta."
        button="Aceptar invitación"
        invalid="Este enlace ya no es válido."
        invalidAction={<a href="/forgot-password">Pedir un enlace nuevo</a>}
        onPress={onAccept}
      />,
    )
    expect(onAccept).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Aceptar invitación' }))
    expect(onAccept).toHaveBeenCalledOnce()
    expect(await screen.findByRole('alert')).toHaveTextContent('Este enlace ya no es válido.')
    expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toBeInTheDocument()
  })

  it('says no connection without the invalid-link action', async () => {
    render(
      <EmailLinkStart
        title="t"
        intro="i"
        button="Continuar"
        invalid="Este enlace ya no es válido."
        invalidAction={<a href="/forgot-password">Pedir un enlace nuevo</a>}
        onPress={async () => 'network'}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
