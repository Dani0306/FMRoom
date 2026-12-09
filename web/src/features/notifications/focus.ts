import { useEffect } from 'react'
import { clearFocus, noteFocus } from './api.ts'

const RENEW_EVERY = 30_000

/**
 * While this conversation is open, the tab visible and the window focused, the database knows,
 * so no push about it reaches me (O4): noted at once, renewed every 30 s (it lapses 45 s after
 * the last note, by the database's clock), cleared on blur, hide or leaving. A write that fails
 * is let go: the note lapses by itself. Not part of opening the conversation (budget 8 counts
 * the reads that bring it to the screen).
 */
export function useReportFocus(channelId: string, myId: string | null, enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !myId) return
    let noted = false
    const inFocus = () => document.visibilityState === 'visible' && document.hasFocus()
    const note = () => {
      noted = true
      void noteFocus(myId, channelId).catch(() => {})
    }
    const clear = () => {
      if (!noted) return
      noted = false
      void clearFocus(myId, channelId).catch(() => {})
    }
    const follow = () => {
      if (inFocus()) {
        if (!noted) note()
      } else clear()
    }
    follow()
    const renew = window.setInterval(() => {
      if (inFocus()) note()
    }, RENEW_EVERY)
    window.addEventListener('focus', follow)
    window.addEventListener('blur', follow)
    document.addEventListener('visibilitychange', follow)
    return () => {
      window.clearInterval(renew)
      window.removeEventListener('focus', follow)
      window.removeEventListener('blur', follow)
      document.removeEventListener('visibilitychange', follow)
      clear()
    }
  }, [channelId, myId, enabled])
}
