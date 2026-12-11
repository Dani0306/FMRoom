// P2: the app's height is the part of the screen the person sees. When a phone's keyboard opens,
// neither `100vh` nor (on an iPhone) `100dvh` shrinks: Safari slides the page up under the
// keyboard instead, and the composer ends up behind it. The visual viewport is what is really
// visible, so `--app-height` follows it and the shell uses that height (`100dvh` until this runs).
// Android Chrome also shrinks the layout itself, from `interactive-widget=resizes-content` in index.html.

/** Set on <html> while the app shell, which never scrolls itself, is on screen. */
export const SHELL_ATTRIBUTE = 'data-app-shell'

/** The visible height in layout pixels: a pinch-zoom (scale above 1) must not shrink the app. */
export function visibleHeight(viewport: Pick<VisualViewport, 'height' | 'scale'>): number {
  return Math.round(viewport.height * viewport.scale)
}

/** Starts following the visual viewport; returns a function that stops. Does nothing without one. */
export function trackVisualViewport(win: Window = window): () => void {
  const viewport = win.visualViewport
  if (!viewport) return () => {}
  const root = win.document.documentElement
  const apply = () => {
    root.style.setProperty('--app-height', `${visibleHeight(viewport)}px`)
    // iOS scrolls the window to bring a focused field into view. The app shell already fits above
    // the keyboard, so while it is on screen the page goes back (not while zoomed in, when the person
    // is panning on purpose). The sign-in pages are ordinary pages: there the person may scroll.
    if (root.hasAttribute(SHELL_ATTRIBUTE) && viewport.scale <= 1.01 && win.scrollY !== 0) win.scrollTo(0, 0)
  }
  apply()
  viewport.addEventListener('resize', apply)
  viewport.addEventListener('scroll', apply)
  return () => {
    viewport.removeEventListener('resize', apply)
    viewport.removeEventListener('scroll', apply)
    root.style.removeProperty('--app-height')
  }
}
