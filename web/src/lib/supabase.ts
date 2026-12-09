import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types.ts'

// The one Supabase client. The only file that reads the address and the key.
// Only the publishable key belongs here: every `VITE_` value ships to the browser.
const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url) throw new Error('VITE_SUPABASE_URL is not set. Copy web/.env.example to web/.env.local.')
if (!publishableKey) {
  throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY is not set. Copy web/.env.example to web/.env.local.')
}

export const supabase = createClient<Database>(url, publishableKey)
