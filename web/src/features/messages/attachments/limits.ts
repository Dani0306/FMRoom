// What may be attached, checked before anything is uploaded (M6). The database and the bucket say
// the same (10 per message, 25 MB each); this is what lets the app say it at once.

export const MAX_FILES = 10
export const MAX_BYTES = 25 * 1024 * 1024

export type Refusal = { kind: 'tooMany' } | { kind: 'tooBig'; name: string }

/** The files that fit beside the ones already attached, and why the others do not. */
export function sortOut(alreadyAttached: number, files: File[]): { accepted: File[]; refused: Refusal[] } {
  const accepted: File[] = []
  const refused: Refusal[] = []
  let room = MAX_FILES - alreadyAttached
  let tooMany = false
  for (const file of files) {
    if (file.size > MAX_BYTES) refused.push({ kind: 'tooBig', name: file.name })
    else if (room <= 0) tooMany = true
    else {
      accepted.push(file)
      room -= 1
    }
  }
  if (tooMany) refused.push({ kind: 'tooMany' })
  return { accepted, refused }
}
