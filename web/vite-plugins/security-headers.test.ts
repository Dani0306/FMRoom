import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildHeaders, inlineScripts, scriptHash } from './security-headers.ts'

const csp = (headers: string) => headers.split('\n').find((line) => line.trim().startsWith('Content-Security-Policy:'))!

describe('the security headers', () => {
  it('allow our own origin and the Supabase project, over https and wss', () => {
    const headers = buildHeaders({ supabaseUrl: 'https://abcd.supabase.co', scriptHashes: ["'sha256-x'"] })
    expect(csp(headers)).toContain("connect-src 'self' https://abcd.supabase.co wss://abcd.supabase.co")
    expect(csp(headers)).toContain("script-src 'self' 'sha256-x'")
    expect(csp(headers)).toContain("img-src 'self' blob: data: https://abcd.supabase.co")
    expect(csp(headers)).toContain("media-src 'self' blob: https://abcd.supabase.co")
    expect(csp(headers)).toContain("frame-ancestors 'none'")
    expect(csp(headers)).not.toContain("script-src 'self' 'unsafe-inline'")
  })
  it('use ws for a local stack', () => {
    expect(csp(buildHeaders({ supabaseUrl: 'http://127.0.0.1:54321', scriptHashes: [] }))).toContain('ws://127.0.0.1:54321')
  })
  it('never cache the worker or the page, and keep hashed assets for a year', () => {
    const headers = buildHeaders({ supabaseUrl: 'https://abcd.supabase.co', scriptHashes: [] })
    expect(headers).toMatch(/\/sw\.js\n {2}Cache-Control: no-cache/)
    expect(headers).toMatch(/\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/)
    // The /* rule sets no Cache-Control, or Cloudflare would join the two.
    expect(headers.split('/sw.js')[0]).not.toContain('Cache-Control')
    for (const line of headers.split('\n')) expect(line.length).toBeLessThan(2000)
  })
  it('refuse an address that is not one', () => {
    expect(() => buildHeaders({ supabaseUrl: 'javascript:alert(1)', scriptHashes: [] })).toThrow()
  })
  it('find inline scripts only, and hash them as the browser does', () => {
    const html = '<script type="module" src="/a.js"></script><script>\n  var a = 1\n</script>'
    expect(inlineScripts(html)).toEqual(['\n  var a = 1\n'])
    expect(scriptHash('\n  var a = 1\n')).toBe(`'sha256-${createHash('sha256').update('\n  var a = 1\n').digest('base64')}'`)
  })
})
