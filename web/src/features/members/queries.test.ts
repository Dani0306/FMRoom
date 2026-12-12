import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase.ts', () => ({ supabase: {} }))
const { applyProfileChange, directoryQuery, myProfileQuery, peopleQuery } = await import('./queries.ts')

const ana = { id: 'a', username: 'ana', display_name: 'Ana', avatar_path: null, role: 'admin', status: 'active' } as const
const beto = { id: 'b', username: 'beto', display_name: 'Beto', avatar_path: null, role: 'member', status: 'active' } as const

// In the directory a person also carries their areas (036); the event never does.
const marketing = { id: 'm', name: 'Marketing' }
const anaIn = { ...ana, areas: [marketing] }
const betoIn = { ...beto, areas: [] }

function clientWith() {
  const client = new QueryClient()
  client.setQueryData(directoryQuery.queryKey, [anaIn, betoIn])
  client.setQueryData(myProfileQuery.queryKey, { ...beto, email: 'beto@fmroom.test', locale: 'es', founder: false })
  return client
}

describe('applyProfileChange', () => {
  it('replaces the person in the directory, in place', () => {
    const client = clientWith()
    applyProfileChange(client, { ...ana, display_name: 'Ana María' })
    // Her areas stay: profile_changed carries none.
    expect(client.getQueryData(directoryQuery.queryKey)).toEqual([{ ...anaIn, display_name: 'Ana María' }, betoIn])
  })

  it('adds a person who just joined', () => {
    const client = clientWith()
    const caro = { id: 'c', username: 'caro', display_name: 'Caro', avatar_path: null, role: 'member', status: 'active' } as const
    applyProfileChange(client, caro)
    expect(client.getQueryData(directoryQuery.queryKey)).toEqual([anaIn, betoIn, { ...caro, areas: [] }])
  })

  it('updates my own profile when the change is mine, keeping what is not in the event', () => {
    const client = clientWith()
    applyProfileChange(client, { ...beto, username: 'beto.r' })
    expect(client.getQueryData(myProfileQuery.queryKey)).toMatchObject({ username: 'beto.r', email: 'beto@fmroom.test', locale: 'es' })
  })

  it('leaves my profile alone when the change is someone else’s', () => {
    const client = clientWith()
    applyProfileChange(client, { ...ana, display_name: 'Ana María' })
    expect(client.getQueryData(myProfileQuery.queryKey)).toMatchObject({ display_name: 'Beto' })
  })

  it('does nothing to a directory that was never loaded', () => {
    const client = new QueryClient()
    applyProfileChange(client, ana)
    expect(client.getQueryData(directoryQuery.queryKey)).toBeUndefined()
  })
})

describe('applyProfileChange on the admin people list', () => {
  it('patches the person and keeps their email', () => {
    const client = new QueryClient()
    client.setQueryData(peopleQuery.queryKey, [{ ...anaIn, email: 'ana@fmroom.test', founder: false }])
    applyProfileChange(client, { ...ana, status: 'removed' })
    expect(client.getQueryData(peopleQuery.queryKey)).toEqual([{ ...anaIn, email: 'ana@fmroom.test', founder: false, status: 'removed' }])
  })
})
