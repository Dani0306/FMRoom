import { listen } from '@/lib/realtime.ts'
import { signOutRevoked } from './api.ts'

// What the app shell needs on every page to notice a removal (A6). Kept apart from queries.ts,
// whose sign-in and sign-out mutations only the pages that use them should load.

/**
 * Listens on my own `user:` topic for `access_revoked`: an admin removed me, so this tab signs
 * itself out at once. Returns a function that stops listening.
 */
export function watchAccess(myId: string): () => void {
  return listen(`user:${myId}`, 'access_revoked', () => {
    void signOutRevoked()
  })
}

export { signOutRevoked }
