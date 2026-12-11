import type { Attachment } from '../api.ts'
import { removeUploads, uploadObject } from './api-upload.ts'
import { prepare, type AttachMode } from './prepare.ts'

// The heavy part of attaching (M6), loaded with the first file: preparing it, then uploading it
// (and a picture's small copy) into the folder of the message being written.

export { removeUploads }

export async function attach(
  file: File,
  where: { channelId: string; messageId: string; id: string },
  onProgress: (share: number) => void,
  signal: AbortSignal,
  /** A voice note (M7): its length and peaks, measured while it was recorded. */
  voice?: { durationMs: number; waveform: number[] },
  /** 037: "Foto o video" or "Archivo · calidad original". */
  mode: AttachMode = 'media',
): Promise<Attachment> {
  const prepared = await prepare(file, mode)
  const folder = `${where.channelId}/${where.messageId}`
  if (prepared.kind === 'video') {
    const path = `${folder}/${where.id}.${prepared.extension}`
    const poster = prepared.poster
    const thumbPath = poster ? `${folder}/${where.id}-thumb.${poster.extension}` : null
    const total = prepared.blob.size + (poster?.blob.size ?? 0)
    // The poster first (it is what others see first), then the video; one progress for both.
    if (poster && thumbPath) await uploadObject(thumbPath, poster.blob, poster.type, (share) => onProgress((share * poster.blob.size) / total), signal)
    const before = poster?.blob.size ?? 0
    await uploadObject(path, prepared.blob, prepared.type, (share) => onProgress((before + share * prepared.blob.size) / total), signal)
    return {
      id: where.id,
      kind: 'video',
      storage_path: path,
      thumb_path: thumbPath,
      file_name: file.name,
      mime_type: prepared.type,
      size_bytes: prepared.blob.size,
      width: prepared.width,
      height: prepared.height,
      duration_ms: prepared.durationMs,
      waveform: null,
    }
  }
  if (prepared.kind === 'file') {
    const path = `${folder}/${where.id}.${prepared.extension}`
    await uploadObject(path, prepared.blob, prepared.type, onProgress, signal)
    return {
      id: where.id,
      kind: voice ? 'voice' : 'file',
      storage_path: path,
      thumb_path: null,
      file_name: file.name,
      mime_type: prepared.type,
      size_bytes: prepared.blob.size,
      width: null,
      height: null,
      duration_ms: voice?.durationMs ?? null,
      waveform: voice?.waveform ?? null,
    }
  }
  const total = prepared.full.blob.size + prepared.thumb.blob.size
  const path = `${folder}/${where.id}.${prepared.full.extension}`
  const thumbPath = `${folder}/${where.id}-thumb.${prepared.thumb.extension}`
  // The small copy first (it is what others see first), then the full one; one progress for both.
  await uploadObject(thumbPath, prepared.thumb.blob, prepared.thumb.type, (share) => onProgress((share * prepared.thumb.blob.size) / total), signal)
  await uploadObject(
    path,
    prepared.full.blob,
    prepared.full.type,
    (share) => onProgress((prepared.thumb.blob.size + share * prepared.full.blob.size) / total),
    signal,
  )
  const base = file.name.replace(/\.[^.]*$/, '') || 'imagen'
  return {
    id: where.id,
    kind: 'image',
    storage_path: path,
    thumb_path: thumbPath,
    // An original keeps its own name; a redrawn copy is named for its new format.
    file_name: prepared.original ? file.name : `${base}.${prepared.full.extension}`,
    mime_type: prepared.full.type,
    size_bytes: prepared.full.blob.size,
    width: prepared.width,
    height: prepared.height,
    duration_ms: null,
    waveform: null,
  }
}
