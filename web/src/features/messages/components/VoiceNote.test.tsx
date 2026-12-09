import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Attachment } from '../api.ts'
import { VoiceNote } from './VoiceNote.tsx'

const note = (id: string): Attachment => ({
  id,
  kind: 'voice',
  storage_path: `c/m/${id}.m4a`,
  thumb_path: null,
  file_name: 'nota-de-voz.m4a',
  mime_type: 'audio/mp4',
  size_bytes: 24000,
  width: null,
  height: null,
  duration_ms: 23_000,
  waveform: Array.from({ length: 48 }, (_, index) => (index * 2) % 100 || 6),
})

let playing: HTMLMediaElement[] = []
beforeEach(() => {
  playing = []
  // jsdom plays nothing: play and pause only change the state and say so, as a browser would.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    playing.push(this)
    Object.defineProperty(this, 'paused', { value: false, configurable: true })
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { value: true, configurable: true })
    this.dispatchEvent(new Event('pause'))
  })
})

describe('VoiceNote', () => {
  it('shows its peaks and length before anything is asked for', () => {
    const signFile = vi.fn()
    const { container } = render(<VoiceNote file={note('a')} signFile={signFile} />)
    expect(screen.getByText('0:23')).toBeInTheDocument()
    expect(container.querySelectorAll('[role=slider] span span')).toHaveLength(48)
    expect(signFile).not.toHaveBeenCalled()
    expect(container.querySelector('audio')).toHaveAttribute('preload', 'none')
  })

  it('play asks for its address then plays; pause pauses', async () => {
    const signFile = vi.fn(async () => 'https://signed/a.m4a')
    const { container } = render(<VoiceNote file={note('a')} signFile={signFile} />)
    await userEvent.click(screen.getByRole('button', { name: 'Reproducir nota de voz' }))
    expect(signFile).toHaveBeenCalledWith('c/m/a.m4a')
    expect(container.querySelector('audio')!.src).toBe('https://signed/a.m4a')
    await userEvent.click(await screen.findByRole('button', { name: 'Pausar nota de voz' }))
    expect(screen.getByRole('button', { name: 'Reproducir nota de voz' })).toBeInTheDocument()
  })

  it('the bars are a slider: arrows move 5 s, Home and End go to either end', async () => {
    render(<VoiceNote file={note('a')} signFile={async () => ''} />)
    const slider = screen.getByRole('slider', { name: 'Posición en la nota de voz' })
    slider.focus()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    expect(slider).toHaveAttribute('aria-valuenow', '10')
    expect(slider).toHaveAttribute('aria-valuetext', '0:10 de 0:23')
    await userEvent.keyboard('{End}')
    expect(slider).toHaveAttribute('aria-valuenow', '23')
    await userEvent.keyboard('{Home}')
    expect(slider).toHaveAttribute('aria-valuenow', '0')
  })

  it('speeds go 1×, 1,5×, 2× and back', async () => {
    render(<VoiceNote file={note('a')} signFile={async () => ''} />)
    await userEvent.click(screen.getByRole('button', { name: 'Velocidad 1×' }))
    await userEvent.click(screen.getByRole('button', { name: 'Velocidad 1,5×' }))
    expect(screen.getByRole('button', { name: 'Velocidad 2×' })).toBeInTheDocument()
  })

  it('starting one note pauses the other', async () => {
    render(
      <>
        <VoiceNote file={note('a')} signFile={async () => 'https://signed/a'} />
        <VoiceNote file={note('b')} signFile={async () => 'https://signed/b'} />
      </>,
    )
    const [first, second] = screen.getAllByRole('button', { name: 'Reproducir nota de voz' })
    await userEvent.click(first!)
    await userEvent.click(second!)
    await act(async () => {})
    expect(screen.getAllByRole('button', { name: 'Reproducir nota de voz' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Pausar nota de voz' })).toHaveLength(1)
    expect(playing.map((element) => element.src)).toEqual(['https://signed/a', 'https://signed/b'])
  })
})
