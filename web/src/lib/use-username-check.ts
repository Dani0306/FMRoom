import { useEffect, useState } from 'react'
import { USERNAME_RULE } from './profile-rules.ts'

/**
 * Where a username stands as it is typed. `unchanged` is the person's own current username,
 * which is theirs to keep (Settings); the invitation has none.
 */
export type UsernameState = 'empty' | 'rule' | 'checking' | 'available' | 'taken' | 'unknown' | 'unchanged'

const PAUSE_MS = 350

/**
 * The rule is checked at once (derived during render); whether it is free is asked after a
 * short pause. An answer is kept with the username it is about, so a stale one never shows.
 */
export function useUsernameCheck(
  username: string,
  check: (username: string) => Promise<boolean>,
  current: string | null = null,
) {
  const [answer, setAnswer] = useState<{ username: string; result: 'available' | 'taken' | 'unknown' } | null>(null)
  const followsRule = USERNAME_RULE.test(username)
  const unchanged = current !== null && username === current
  const shouldAsk = followsRule && !unchanged

  const state: UsernameState =
    username === ''
      ? 'empty'
      : !followsRule
        ? 'rule'
        : unchanged
          ? 'unchanged'
          : answer?.username === username
            ? answer.result
            : 'checking'

  useEffect(() => {
    if (!shouldAsk) return
    let live = true
    const timer = setTimeout(() => {
      check(username).then(
        (free) => live && setAnswer({ username, result: free ? 'available' : 'taken' }),
        () => live && setAnswer({ username, result: 'unknown' }),
      )
    }, PAUSE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [username, shouldAsk, check])

  return {
    state,
    /** The server refused it on save: someone took it in the meantime. */
    markTaken: () => setAnswer({ username, result: 'taken' }),
  }
}
