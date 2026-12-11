import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Attachment } from '../api.ts'
import { sortOut, type Refusal } from './limits.ts'
import type { AttachMode } from './prepare.ts'

// The files attached to the message being written (M6). This hook and the limits are first-screen
// code; preparing and uploading load with the first file (./work.ts). The message's id is made
// with the first file: it names the folder the files go into, and is the id it is sent with.

export type Upload = {
  id: string
  name: string
  size: number
  /** A picture's preview while it uploads (an object address on this device). */
  preview: string | null
  status: 'uploading' | 'done' | 'failed'
  progress: number
  attachment: Attachment | null
}

type State = { channelId: string; messageId: string | null; uploads: Upload[] }

const load = () => import('./work.ts')

export function useAttachments(channelId: string, onRefused: (refusals: Refusal[]) => void) {
  const [state, setState] = useState<State>({ channelId, messageId: null, uploads: [] })
  // The latest state, read by callbacks that run after an upload finishes.
  const current = useRef(state)
  const files = useRef(new Map<string, File>())
  // 037: how each file was attached, so a retry prepares it the same way.
  const modes = useRef(new Map<string, AttachMode>())
  const controllers = useRef(new Map<string, AbortController>())
  // "Send when the uploads are done" (M6): called the moment the last one finishes.
  const whenDone = useRef<(() => void) | null>(null)

  const commit = useCallback((next: State) => {
    current.current = next
    setState(next)
  }, [])

  // Another conversation: what was attached here stays behind (the daily sweep takes it).
  if (state.channelId !== channelId) setState({ channelId, messageId: null, uploads: [] })
  // The callbacks read `current`: brought up to date before anything else runs, and a send that
  // was waiting in the last conversation is forgotten.
  useLayoutEffect(() => {
    if (current.current.channelId !== state.channelId) whenDone.current = null
    current.current = state
  }, [state])

  const isReady = (uploads: Upload[]) => uploads.every((upload) => upload.status === 'done')

  /** Called after a change: a waiting send goes once every file is stored. */
  const settle = useCallback(() => {
    const uploads = current.current.uploads
    if (whenDone.current && uploads.length > 0 && isReady(uploads)) {
      const run = whenDone.current
      whenDone.current = null
      run()
    }
  }, [])

  const update = useCallback(
    (id: string, change: Partial<Upload>) => {
      const was = current.current
      commit({ ...was, uploads: was.uploads.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)) })
      settle()
    },
    [commit, settle],
  )

  const start = useCallback(
    (id: string, file: File, messageId: string) => {
      const controller = new AbortController()
      controllers.current.set(id, controller)
      update(id, { status: 'uploading', progress: 0 })
      void load()
        .then((work) =>
          work.attach(file, { channelId, messageId, id }, (progress) => update(id, { progress }), controller.signal, undefined, modes.current.get(id) ?? 'media'),
        )
        .then((attachment) => update(id, { status: 'done', progress: 1, attachment }))
        .catch((error: unknown) => {
          if ((error as { aborted?: boolean }).aborted) return
          update(id, { status: 'failed' })
        })
    },
    [channelId, update],
  )

  const add = useCallback(
    (list: File[], mode: AttachMode = 'media') => {
      const was = current.current
      const { accepted, refused } = sortOut(was.uploads.length, list)
      if (refused.length) onRefused(refused)
      if (!accepted.length) return
      const messageId = was.messageId ?? crypto.randomUUID()
      const added = accepted.map((file): Upload => {
        const id = crypto.randomUUID()
        files.current.set(id, file)
        modes.current.set(id, mode)
        return {
          id,
          name: file.name,
          size: file.size,
          preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
          status: 'uploading',
          progress: 0,
          attachment: null,
        }
      })
      commit({ ...was, messageId, uploads: [...was.uploads, ...added] })
      for (const upload of added) start(upload.id, files.current.get(upload.id)!, messageId)
    },
    [onRefused, start, commit],
  )

  const forget = useCallback((upload: Upload) => {
    // Only one still on its way is stopped; a finished one is left as it is.
    if (upload.status === 'uploading') controllers.current.get(upload.id)?.abort()
    controllers.current.delete(upload.id)
    files.current.delete(upload.id)
    modes.current.delete(upload.id)
    if (upload.preview) URL.revokeObjectURL(upload.preview)
  }, [])

  /** ✕ on one file: stops it, and removes what was stored of it. */
  const remove = useCallback(
    (id: string) => {
      const was = current.current
      const upload = was.uploads.find((item) => item.id === id)
      if (!upload) return
      forget(upload)
      const stored = upload.attachment ? [upload.attachment.storage_path, upload.attachment.thumb_path].filter((path): path is string => !!path) : []
      if (stored.length) void load().then((work) => work.removeUploads(stored))
      commit({ ...was, uploads: was.uploads.filter((item) => item.id !== id) })
      settle()
    },
    [forget, commit, settle],
  )

  const retry = useCallback(
    (id: string) => {
      const file = files.current.get(id)
      const messageId = current.current.messageId
      if (file && messageId) start(id, file, messageId)
    },
    [start],
  )

  /** Sent: the files are the message's now; the next message gets a new id. */
  const sent = useCallback(() => {
    for (const upload of current.current.uploads) forget(upload)
    whenDone.current = null
    commit({ ...current.current, messageId: null, uploads: [] })
  }, [forget, commit])

  /** Runs `then` once every file is stored: now if they are, else when the last one finishes. */
  const whenReady = useCallback(
    (then: () => void) => {
      whenDone.current = then
      settle()
    },
    [settle],
  )

  /** Nothing waits any more (the text was cleared, or every file removed). */
  const stopWaiting = useCallback(() => {
    whenDone.current = null
  }, [])

  // Leaving the conversation (or the app) stops what is still uploading.
  useEffect(() => {
    const running = controllers.current
    return () => running.forEach((controller) => controller.abort())
  }, [channelId])

  const uploads = state.uploads
  return {
    uploads,
    messageId: state.messageId,
    /** Every file stored: the message can go. */
    ready: isReady(uploads),
    attachments: uploads.flatMap((upload) => (upload.attachment ? [upload.attachment] : [])),
    /** The same, read when a waiting send finally goes. */
    current: () => ({ messageId: current.current.messageId, attachments: current.current.uploads.flatMap((upload) => (upload.attachment ? [upload.attachment] : [])) }),
    add,
    remove,
    retry,
    sent,
    whenReady,
    stopWaiting,
  }
}

export type Attachments = ReturnType<typeof useAttachments>
