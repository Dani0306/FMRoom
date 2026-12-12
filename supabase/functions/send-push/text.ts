// What a notification says, in the receiver's language (O4): who, where, and the first line.
// The worker that shows it has no dictionaries of its own, so the words are here, both languages
// with the same keys, as the email templates carry both.

export type Locale = 'es' | 'en'

const es = {
  inChannel: '{name} en #{channel}',
  pictureOne: 'Envió una foto',
  pictureOther: 'Envió {count} fotos',
  fileOne: 'Envió un archivo',
  fileOther: 'Envió {count} archivos',
  voice: 'Envió una nota de voz',
  videoOne: 'Envió un video',
  videoOther: 'Envió {count} videos',
  someone: 'Alguien',
  taskIn: '{name} te asignó una tarea en #{channel}',
  task: '{name} te asignó una tarea',
  taskEveryoneIn: '{name} asignó una tarea a todos en #{channel}',
  taskEveryone: '{name} les asignó una tarea',
}

const en: Record<keyof typeof es, string> = {
  inChannel: '{name} in #{channel}',
  pictureOne: 'Sent a picture',
  pictureOther: 'Sent {count} pictures',
  fileOne: 'Sent a file',
  fileOther: 'Sent {count} files',
  voice: 'Sent a voice note',
  videoOne: 'Sent a video',
  videoOther: 'Sent {count} videos',
  someone: 'Someone',
  taskIn: '{name} gave you a task in #{channel}',
  task: '{name} gave you a task',
  taskEveryoneIn: '{name} gave everyone a task in #{channel}',
  taskEveryone: '{name} gave you both a task',
}

const dictionaries: Record<Locale, typeof es> = { es, en }

export type PushMessage = {
  kind: 'public' | 'private' | 'dm'
  channel_name: string | null
  author_name: string
  first_line: string | null
  images: number
  files: number
  voice: number
  /** 037: absent from a claim made before videos existed. */
  videos?: number
}

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

/** The notification's title and body for one receiver. */
export function pushText(locale: Locale, message: PushMessage): { title: string; body: string } {
  const words = dictionaries[locale] ?? es
  const name = message.author_name || words.someone
  const title = message.kind === 'dm' || !message.channel_name ? name : fill(words.inChannel, { name, channel: message.channel_name })
  let body = message.first_line ?? ''
  if (!body) {
    if (message.images > 0) body = message.images === 1 ? words.pictureOne : fill(words.pictureOther, { count: message.images })
    else if ((message.videos ?? 0) > 0) body = message.videos === 1 ? words.videoOne : fill(words.videoOther, { count: message.videos ?? 0 })
    else if (message.voice > 0) body = words.voice
    else if (message.files > 0) body = message.files === 1 ? words.fileOne : fill(words.fileOther, { count: message.files })
  }
  return { title, body }
}

export type PushTask = {
  kind: 'public' | 'private' | 'dm'
  channel_name: string | null
  actor_name: string
  title: string
  /** Given to everyone in the conversation (O8), not to the receiver alone. */
  everyone?: boolean
}

/** A task given to the receiver (O6): who gave it and where, and the task's title. */
export function taskText(locale: Locale, task: PushTask): { title: string; body: string } {
  const words = dictionaries[locale] ?? es
  const name = task.actor_name || words.someone
  const inChannel = task.kind !== 'dm' && task.channel_name
  const title = task.everyone
    ? inChannel
      ? fill(words.taskEveryoneIn, { name, channel: task.channel_name ?? '' })
      : fill(words.taskEveryone, { name })
    : inChannel
      ? fill(words.taskIn, { name, channel: task.channel_name ?? '' })
      : fill(words.task, { name })
  return { title, body: task.title }
}
