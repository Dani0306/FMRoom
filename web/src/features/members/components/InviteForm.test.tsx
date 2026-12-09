import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { InviteForm } from './InviteForm.tsx'

type OnInvite = ComponentProps<typeof InviteForm>['onInvite']

function setup(impl: OnInvite) {
  const onInvite = vi.fn<OnInvite>(impl)
  render(<InviteForm onInvite={onInvite} />)
  return { onInvite, email: screen.getByLabelText('Correo'), button: screen.getByRole('button', { name: 'Enviar invitación' }) }
}

describe('InviteForm', () => {
  it('invites a member by default, then says so and empties the field', async () => {
    const { onInvite, email, button } = setup(async ({ email: to }) => ({ sent: 'invited', email: to }))
    await userEvent.type(email, ' diego@fmroom.test ')
    await userEvent.click(button)
    expect(onInvite).toHaveBeenCalledWith({ email: 'diego@fmroom.test', role: 'member' })
    expect(await screen.findByRole('status')).toHaveTextContent('Invitación enviada a diego@fmroom.test.')
    expect(email).toHaveValue('')
  })

  it('can invite an admin', async () => {
    const { onInvite, email, button } = setup(async ({ email: to }) => ({ sent: 'invited', email: to }))
    await userEvent.type(email, 'a@fmroom.test')
    await userEvent.click(screen.getByRole('radio', { name: 'Administrador' }))
    await userEvent.click(button)
    expect(onInvite).toHaveBeenCalledWith({ email: 'a@fmroom.test', role: 'admin' })
  })

  it('says when the person is already in FMRoom, and keeps the email', async () => {
    const { email, button } = setup(async () => ({ error: 'already_member' }))
    await userEvent.type(email, 'caro@fmroom.test')
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa persona ya está en FMRoom.')
    expect(email).toHaveValue('caro@fmroom.test')
  })

  it('asks for an email and sends nothing when empty', async () => {
    const { onInvite, button } = setup(async () => ({ error: 'unknown' }))
    await userEvent.click(button)
    expect(screen.getByText('Escribe un correo.')).toBeInTheDocument()
    expect(onInvite).not.toHaveBeenCalled()
  })
})
