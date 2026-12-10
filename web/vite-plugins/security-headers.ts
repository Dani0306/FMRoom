// P1: the security headers Cloudflare Pages serves with the app, written into `dist/_headers`
// after each build. The content security policy lets the page run only our own code (and the
// theme script before the first paint, by its hash) and talk only to our own origin and the
// Supabase project the build points at: "no third-party script, ever", enforced by the browser.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** Every inline script of a page (the text between the tags, exactly as the browser hashes it). */
export function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]!)
}

export const scriptHash = (script: string) => `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`

/** The `_headers` file for a build that talks to this Supabase project. */
export function buildHeaders({ supabaseUrl, scriptHashes }: { supabaseUrl: string; scriptHashes: string[] }): string {
  const api = new URL(supabaseUrl)
  if (api.protocol !== 'https:' && api.protocol !== 'http:') throw new Error(`Not a Supabase address: ${supabaseUrl}`)
  const origin = api.origin
  const socket = `${api.protocol === 'https:' ? 'wss:' : 'ws:'}//${api.host}`
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
    // React's style attributes (the space reserved for pictures and voice notes).
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${origin}`,
    `media-src 'self' blob: ${origin}`,
    `connect-src 'self' ${origin} ${socket}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
  return [
    '/*',
    `  Content-Security-Policy: ${policy}`,
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: no-referrer',
    '  Permissions-Policy: microphone=(self), camera=(self), geolocation=()',
    '  Strict-Transport-Security: max-age=31536000',
    // The worker and the page are asked again on every load: a deploy reaches people through
    // "Hay una nueva versión". Everything under /assets/ has its hash in its name.
    '/sw.js',
    '  Cache-Control: no-cache',
    '/index.html',
    '  Cache-Control: no-cache',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n')
}

/** Writes `dist/_headers` once the build is done. Fails the build rather than ship a policy that would break the page. */
export function securityHeaders(): Plugin {
  let outDir = 'dist'
  let supabaseUrl = ''
  let mode = 'production'
  return {
    name: 'fmroom-security-headers',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir)
      supabaseUrl = config.env.VITE_SUPABASE_URL ?? ''
      mode = config.mode
    },
    closeBundle() {
      if (!supabaseUrl) throw new Error('VITE_SUPABASE_URL is not set: the security headers need the Supabase address')
      // The cloud build (`npm run build:cloud`, `.env.cloud.local`) must point at the cloud project.
      if (mode === 'cloud' && !supabaseUrl.startsWith('https://')) {
        throw new Error('The cloud build points at a non-https Supabase address: set web/.env.cloud.local (see README)')
      }
      const scripts = inlineScripts(readFileSync(join(outDir, 'index.html'), 'utf8'))
      if (scripts.length !== 1) throw new Error(`index.html should have exactly one inline script (the theme), found ${scripts.length}`)
      writeFileSync(join(outDir, '_headers'), buildHeaders({ supabaseUrl, scriptHashes: scripts.map(scriptHash) }))
    },
  }
}
