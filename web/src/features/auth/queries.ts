import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { getSignedInEmail, onAuthEvent, signIn, signOut } from './api.ts'

export function useSignIn() {
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) => signIn(email, password),
    // Run even offline (and fail as "no connection") instead of pausing: a paused mutation
    // is what the persisted cache writes to IndexedDB, and this one carries the password.
    networkMode: 'always',
  })
}

/** The email the person is signed in with, for Settings. Null while unknown or signed out. */
export function useSignedInEmail(): string | null {
  const [email, setEmail] = useState<string | null>(getSignedInEmail)
  useEffect(() => onAuthEvent((_event, next) => setEmail(next)), [])
  return email
}

/** Signs out of this device. The cache is emptied by the SIGNED_OUT rule (lib/query.ts). */
export function useSignOut() {
  return useMutation({ mutationFn: signOut, networkMode: 'always' })
}
