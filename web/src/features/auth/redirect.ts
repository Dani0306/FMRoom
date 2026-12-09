const SIGN_IN_PAGES = ['/login', '/accept-invite', '/forgot-password', '/reset-password']

/**
 * The address to return to after signing in, if it is safe: a path inside this app.
 * Anything else (another site, `//host`, a sign-in page, garbage) becomes `/`, so a crafted
 * link cannot send someone elsewhere after they type their password.
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  let path: string
  try {
    const url = new URL(value, 'http://app.invalid')
    if (url.origin !== 'http://app.invalid') return '/'
    path = url.pathname + url.search + url.hash
  } catch {
    return '/'
  }
  const pathname = path.split(/[?#]/)[0]!
  if (SIGN_IN_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`))) return '/'
  return path
}
