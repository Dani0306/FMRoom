import { useEffect, useState } from 'react'

export type Availability = 'checking' | 'available' | 'taken' | 'unknown'

const PAUSE_MS = 350

/**
 * Asks whether `value` is free after a short pause in typing. The answer is kept with the value
 * it is about, so a stale answer never shows: while the value has no answer yet it is `checking`.
 * Used for usernames (A3, A5) and public channel names (C3).
 */
export function useAvailability(value: string, shouldAsk: boolean, check: (value: string) => Promise<boolean>) {
  const [answer, setAnswer] = useState<{ value: string; result: Exclude<Availability, 'checking'> } | null>(null)

  useEffect(() => {
    if (!shouldAsk) return
    let live = true
    const timer = setTimeout(() => {
      check(value).then(
        (free) => live && setAnswer({ value, result: free ? 'available' : 'taken' }),
        () => live && setAnswer({ value, result: 'unknown' }),
      )
    }, PAUSE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [value, shouldAsk, check])

  const result: Availability = answer?.value === value ? answer.result : 'checking'
  return {
    result,
    /** The server refused it on save: someone took it in the meantime. */
    markTaken: () => setAnswer({ value, result: 'taken' }),
  }
}
