import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { usernameFromAddress } from './address.ts'
import { getSignedInEmail, onAuthEvent, signIn, signOut } from './api.ts'

export function useSignIn() {
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) => signIn(username, password),
    // Run even offline (and fail as "no connection") instead of pausing: a paused mutation
    // is what the persisted cache writes to IndexedDB, and this one carries the password.
    networkMode: 'always',
  })
}

/** The username the person signed in with (read from Auth's address), for Settings. Null while unknown or signed out. */
export function useSignedInUsername(): string | null {
  const [email, setEmail] = useState<string | null>(getSignedInEmail)
  useEffect(() => onAuthEvent((_event, next) => setEmail(next)), [])
  return usernameFromAddress(email)
}

/** Signs out of this device. The cache is emptied by the SIGNED_OUT rule (lib/query.ts). */
export function useSignOut() {
  return useMutation({ mutationFn: signOut, networkMode: 'always' })
}
