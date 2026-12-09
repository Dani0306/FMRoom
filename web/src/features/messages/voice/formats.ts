// The format voice notes are recorded in (M7): MP4 with AAC, which Chrome (158, asked directly)
// and Safari both record and every target plays; WebM/Opus only where a browser cannot make MP4.

export const RECORDING_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'] as const

/** The first type the browser records; null when it records none of them. */
export function pickRecordingType(isSupported: (type: string) => boolean): string | null {
  return RECORDING_TYPES.find((type) => isSupported(type)) ?? null
}

/** The stored file's extension and plain type for a recording type. */
export function fileFor(type: string): { extension: string; mimeType: string } {
  return type.startsWith('audio/mp4') ? { extension: 'm4a', mimeType: 'audio/mp4' } : { extension: 'webm', mimeType: 'audio/webm' }
}

/** Five minutes, the longest a note may be. */
export const MAX_VOICE_MS = 5 * 60 * 1000
