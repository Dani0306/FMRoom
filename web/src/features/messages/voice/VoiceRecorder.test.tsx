import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

const startRecording = vi.hoisted(() => vi.fn())
vi.mock('./recorder.ts', async (original) => ({ ...(await original<typeof import('./recorder.ts')>()), startRecording }))
const { RecordingFailed } = await import('./recorder.ts')
const { default: VoiceRecorder } = await import('./VoiceRecorder.tsx')

describe('VoiceRecorder', () => {
  it('a refused microphone says how to allow it in each browser, and asks again on request', async () => {
    startRecording.mockRejectedValue(new RecordingFailed('denied'))
    render(<VoiceRecorder onSend={async () => {}} onClose={() => {}} />)
    expect(await screen.findByText('FMRoom no tiene permiso para usar el micrófono.')).toBeInTheDocument()
    expect(screen.getByText(/En Chrome:/)).toBeInTheDocument()
    expect(screen.getByText(/En Safari:/)).toBeInTheDocument()
    expect(screen.getByText(/En un iPhone:/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }))
    expect(startRecording).toHaveBeenCalledTimes(2)
  })
  it('a browser that cannot record says so, with no Intentar de nuevo', async () => {
    startRecording.mockRejectedValue(new RecordingFailed('unsupported'))
    const onClose = vi.fn()
    render(<VoiceRecorder onSend={async () => {}} onClose={onClose} />)
    expect(await screen.findByText('Este navegador no puede grabar audio.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalled()
  })
})
