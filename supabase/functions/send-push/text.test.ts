import { pushText, type PushMessage } from './text.ts'

// No assert library: nothing is downloaded at test time.
function assertEquals(actual: string, expected: string) {
  if (actual !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}

const base: PushMessage = { kind: 'public', channel_name: 'general', author_name: 'Ana', first_line: null, images: 0, files: 0, voice: 0, videos: 0 }

Deno.test('a message with only a video says so, in each language', () => {
  assertEquals(pushText('es', { ...base, videos: 1 }).body, 'Envió un video')
  assertEquals(pushText('en', { ...base, videos: 2 }).body, 'Sent 2 videos')
})

Deno.test('pictures come first, and the first line wins over any file', () => {
  assertEquals(pushText('es', { ...base, images: 1, videos: 1 }).body, 'Envió una foto')
  assertEquals(pushText('es', { ...base, first_line: 'Mira esto', videos: 1 }).body, 'Mira esto')
})

Deno.test('a claim from before videos still reads', () => {
  const { videos: _videos, ...old } = base
  assertEquals(pushText('es', { ...old, files: 1 }).body, 'Envió un archivo')
})
