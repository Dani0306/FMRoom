import { USERNAME_RULE } from './profile-rules.ts'
import { useAvailability } from './use-availability.ts'

/**
 * Where a username stands as it is typed. `unchanged` is the person's own current username,
 * which is theirs to keep (Settings); the invitation has none.
 */
export type UsernameState = 'empty' | 'rule' | 'checking' | 'available' | 'taken' | 'unknown' | 'unchanged'

/**
 * The rule is checked at once (derived during render); whether it is free is asked after a
 * short pause (useAvailability).
 */
export function useUsernameCheck(
  username: string,
  check: (username: string) => Promise<boolean>,
  current: string | null = null,
) {
  const followsRule = USERNAME_RULE.test(username)
  const unchanged = current !== null && username === current
  const { result, markTaken } = useAvailability(username, followsRule && !unchanged, check)

  const state: UsernameState =
    username === '' ? 'empty' : !followsRule ? 'rule' : unchanged ? 'unchanged' : result

  return { state, markTaken }
}
