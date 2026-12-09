import { supabase } from '@/lib/supabase.ts'

// Notifications' writes made by the conversation page itself (O4): the note that I have this
// conversation open and in focus, so send-push skips me there. The database sets how long it
// lasts (45 s by its own clock); a failure is ignored, as the note lapses by itself.

export async function noteFocus(myId: string, channelId: string): Promise<void> {
  await supabase.from('channel_focus').upsert({ user_id: myId, channel_id: channelId }, { onConflict: 'user_id,channel_id' })
}

export async function clearFocus(myId: string, channelId: string): Promise<void> {
  await supabase.from('channel_focus').delete().eq('user_id', myId).eq('channel_id', channelId)
}
