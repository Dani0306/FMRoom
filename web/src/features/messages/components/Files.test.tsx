import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Attachment } from '../api.ts'
import { pathsToSign } from '../queries.ts'
import { AttachmentTray } from './AttachmentTray.tsx'
import { Composer } from './Composer.tsx'
import { MessageFiles } from './MessageFiles.tsx'

vi.mock('@/features/channels/queries.ts', () => ({ noteMessage: () => {}, refreshMyChannels: () => {} }))
vi.mock('@/lib/supabase.ts', () => ({ supabase: {} }))

const picture: Attachment = { id: 'p', kind: 'image', storage_path: 'c/m/p.webp', thumb_path: 'c/m/p-thumb.webp', file_name: 'foto.webp', mime_type: 'image/webp', size_bytes: 50000, width: 1600, height: 1200, duration_ms: null, waveform: null }
const pdf: Attachment = { id: 'd', kind: 'file', storage_path: 'c/m/d.pdf', thumb_path: null, file_name: 'contrato.pdf', mime_type: 'application/pdf', size_bytes: 1_240_000, width: null, height: null, duration_ms: null, waveform: null }

describe('MessageFiles', () => {
  it('a picture keeps its box before it loads; a file shows its type and size; each opens', async () => {
    const onOpen = vi.fn()
    render(<MessageFiles files={[picture, pdf]} urls={{}} onOpen={onOpen} signFile={vi.fn()} />)
    const box = screen.getByRole('button', { name: 'Ver imagen foto.webp' })
    expect(box).toHaveStyle({ width: '320px', aspectRatio: '320 / 240' })
    expect(box.querySelector('img')).toBeNull()
    const card = screen.getByRole('button', { name: 'Descargar contrato.pdf' })
    expect(card).toHaveTextContent('PDF · 1,2 MB')
    await userEvent.click(card)
    expect(onOpen).toHaveBeenCalledWith(pdf, card)
  })
  it('the small copy is drawn once its address is known', () => {
    render(<MessageFiles files={[picture]} urls={{ 'c/m/p-thumb.webp': 'https://signed/p' }} onOpen={() => {}} signFile={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Ver imagen foto.webp' }).querySelector('img')).toHaveAttribute('src', 'https://signed/p')
  })
  it('only pictures of messages not deleted are signed, and only their small copies', () => {
    const message = (over: object) => ({ id: 'm', channel_id: 'c', author_id: 'a', body: '', reply_to_id: null, created_at: '', edited_at: null, deleted_at: null, mentions: [], attachments: [picture, pdf], ...over })
    expect(pathsToSign([message({}), message({ deleted_at: 'x' })])).toEqual(['c/m/p-thumb.webp'])
  })
})

const clip: Attachment = { id: 'v', kind: 'video', storage_path: 'c/m/v.mp4', thumb_path: 'c/m/v-thumb.webp', file_name: 'ensayo.mp4', mime_type: 'video/mp4', size_bytes: 9_000_000, width: 1080, height: 1920, duration_ms: 65_000, waveform: null }

describe('a video (037)', () => {
  it('keeps its box, shows its poster and length, and asks for nothing before play', () => {
    const signFile = vi.fn()
    render(<MessageFiles files={[clip]} urls={{ 'c/m/v-thumb.webp': 'https://signed/poster' }} onOpen={() => {}} signFile={signFile} />)
    const play = screen.getByRole('button', { name: 'Reproducir ensayo.mp4' })
    const box = play.parentElement!
    expect(box).toHaveStyle({ width: '180px', aspectRatio: '180 / 320' })
    expect(box.querySelector('img')).toHaveAttribute('src', 'https://signed/poster')
    expect(box).toHaveTextContent('1:05')
    expect(box.querySelector('video')).toBeNull()
    expect(signFile).not.toHaveBeenCalled()
  })

  it('play signs the video and hands it to the browser\'s own player', async () => {
    const signFile = vi.fn().mockResolvedValue('https://signed/video')
    render(<MessageFiles files={[clip]} urls={{}} onOpen={() => {}} signFile={signFile} />)
    await userEvent.click(screen.getByRole('button', { name: 'Reproducir ensayo.mp4' }))
    expect(signFile).toHaveBeenCalledWith('c/m/v.mp4')
    const video = await screen.findByLabelText('ensayo.mp4')
    expect(video.tagName).toBe('VIDEO')
    expect(video).toHaveAttribute('src', 'https://signed/video')
    expect(video).toHaveAttribute('controls')
  })

  it('one this browser cannot play says so and offers the download', async () => {
    const onOpen = vi.fn()
    render(<MessageFiles files={[clip]} urls={{}} onOpen={onOpen} signFile={vi.fn().mockResolvedValue('https://signed/video')} />)
    await userEvent.click(screen.getByRole('button', { name: 'Reproducir ensayo.mp4' }))
    const video = await screen.findByLabelText('ensayo.mp4')
    video.dispatchEvent(new Event('error'))
    expect(await screen.findByText('Este video no se puede reproducir aquí.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Descargar' }))
    expect(onOpen).toHaveBeenCalledWith(clip, expect.any(HTMLElement))
  })

  it('its poster is signed with the conversation, never the video itself', () => {
    const message = { id: 'm', channel_id: 'c', author_id: 'a', body: '', reply_to_id: null, created_at: '', edited_at: null, deleted_at: null, mentions: [], attachments: [clip, { ...clip, id: 'w', thumb_path: null }] }
    expect(pathsToSign([message])).toEqual(['c/m/v-thumb.webp'])
  })
})

describe('AttachmentTray', () => {
  it('shows each file with its progress, a failed one with Reintentar, and ✕ on all', async () => {
    const onRemove = vi.fn()
    const onRetry = vi.fn()
    render(
      <AttachmentTray
        uploads={[
          { id: 'a', name: 'foto.jpg', size: 10, preview: null, status: 'uploading', progress: 0.4, attachment: null },
          { id: 'b', name: 'roto.pdf', size: 10, preview: null, status: 'failed', progress: 0, attachment: null },
        ]}
        onRemove={onRemove}
        onRetry={onRetry}
      />,
    )
    expect(screen.getByRole('progressbar', { name: 'Subiendo foto.jpg' })).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByText('No se pudo subir')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Quitar foto.jpg' }))
    expect(onRetry).toHaveBeenCalledWith('b')
    expect(onRemove).toHaveBeenCalledWith('a')
  })
})

describe('Composer with files', () => {
  beforeAll(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  })
  const files = (over: object = {}) => ({
    uploads: [{ id: 'a', name: 'foto.jpg', size: 10, preview: null, status: 'uploading' as const, progress: 0.5, attachment: null }],
    messageId: 'm',
    ready: false,
    attachments: [],
    current: () => ({ messageId: 'm', attachments: [] }),
    add: vi.fn(),
    remove: vi.fn(),
    retry: vi.fn(),
    sent: vi.fn(),
    whenReady: vi.fn(),
    stopWaiting: vi.fn(),
    ...over,
  })
  it('sending while files upload waits, says so, and asks to be told when they are done', async () => {
    const onSend = vi.fn()
    const attached = files()
    render(<Composer channelName="general" initialDraft="" onDraftChange={() => {}} onSend={onSend} files={attached} />)
    const send = screen.getByRole('button', { name: 'Enviar' })
    expect(send).toBeEnabled()
    await userEvent.click(send)
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.getByText('Se enviará cuando terminen las subidas.')).toBeInTheDocument()
    expect(attached.whenReady).toHaveBeenCalledOnce()
  })
  it('with every file stored, files alone can be sent', async () => {
    const onSend = vi.fn()
    render(<Composer channelName="general" initialDraft="" onDraftChange={() => {}} onSend={onSend} files={files({ ready: true })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(onSend).toHaveBeenCalledWith('')
  })
  it('the paperclip chooses files; a pasted picture attaches', async () => {
    const attached = files({ uploads: [] })
    render(<Composer channelName="general" initialDraft="" onDraftChange={() => {}} onSend={() => {}} files={attached} />)
    expect(screen.getByRole('button', { name: 'Adjuntar archivos' })).toBeInTheDocument()
    const image = new File(['x'], 'captura.png', { type: 'image/png' })
    await userEvent.click(screen.getByRole('textbox', { name: 'Escribe un mensaje' }))
    await userEvent.paste({ files: [image] } as unknown as DataTransfer)
    expect(attached.add).toHaveBeenCalledWith([image])
  })
})
