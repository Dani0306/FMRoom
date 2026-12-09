import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const device = vi.hoisted(() => ({
  deviceState: vi.fn(async (): Promise<string> => 'off'),
  turnOn: vi.fn(async (): Promise<string> => 'on'),
  turnOff: vi.fn(async (): Promise<string> => 'off'),
}))
vi.mock('./device-push.ts', () => device)
const { NotificationsSection } = await import('./settings-section.tsx')

const requestPermission = vi.fn(async () => 'granted' as NotificationPermission)
vi.stubGlobal('Notification', { permission: 'default', requestPermission })
afterEach(() => vi.clearAllMocks())

describe('Notifications on this device', () => {
  it('asks the browser nothing on load, and asks inside the press', async () => {
    render(<NotificationsSection myId="ana" />)
    const toggle = await screen.findByRole('switch', { name: 'Recibir notificaciones aquí' })
    expect(requestPermission).not.toHaveBeenCalled()
    await userEvent.click(toggle)
    expect(requestPermission).toHaveBeenCalledOnce()
    expect(device.turnOn).toHaveBeenCalledWith('ana', expect.any(Promise))
    await vi.waitFor(() => expect(screen.getByRole('switch')).toBeChecked())
  })

  it('waits, disabled, until it knows who I am, rather than ignoring a press', async () => {
    render(<NotificationsSection myId={null} />)
    expect(await screen.findByRole('switch')).toHaveAttribute('aria-disabled', 'true')
  })

  it('turns off without asking anything', async () => {
    device.deviceState.mockResolvedValueOnce('on')
    render(<NotificationsSection myId="ana" />)
    const toggle = await screen.findByRole('switch')
    await vi.waitFor(() => expect(toggle).toBeChecked())
    await userEvent.click(toggle)
    expect(device.turnOff).toHaveBeenCalledOnce()
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('on an iPhone outside the app: the two steps, and no switch', async () => {
    device.deviceState.mockResolvedValueOnce('install')
    render(<NotificationsSection myId="ana" />)
    expect(await screen.findByText('En Safari, toca Compartir.')).toBeInTheDocument()
    expect(screen.getByText('Elige «Agregar a inicio» y abre FMRoom desde ahí.')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('blocked: how to allow it, and no dead switch', async () => {
    device.deviceState.mockResolvedValueOnce('blocked')
    render(<NotificationsSection myId="ana" />)
    expect(await screen.findByText(/están bloqueadas/)).toBeInTheDocument()
    expect(screen.getByText(/En Chrome/)).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('a browser that cannot: one line', async () => {
    device.deviceState.mockResolvedValueOnce('unsupported')
    render(<NotificationsSection myId="ana" />)
    expect(await screen.findByText('Este navegador no puede recibir notificaciones.')).toBeInTheDocument()
  })
})
