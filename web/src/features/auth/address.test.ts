import { describe, expect, it } from 'vitest'
import { signInAddress, usernameFromAddress } from './address.ts'

describe('signInAddress', () => {
  it('builds the hidden address from a username', () => {
    expect(signInAddress('ana')).toBe('ana@users.fmroom.invalid')
  })
  it('forgives capitals, spaces around it and a leading @', () => {
    expect(signInAddress('  Ana ')).toBe('ana@users.fmroom.invalid')
    expect(signInAddress('@beto.r_2')).toBe('beto.r_2@users.fmroom.invalid')
  })
  it('refuses what can never be a username, so nothing is sent', () => {
    for (const typed of ['', 'ab', 'a'.repeat(21), 'ana@fmroom.test', 'an a', 'ñandú']) expect(signInAddress(typed)).toBeNull()
  })
})

describe('usernameFromAddress', () => {
  it('reads the username back', () => {
    expect(usernameFromAddress('dana.p@users.fmroom.invalid')).toBe('dana.p')
  })
  it('gives nothing for any other address', () => {
    expect(usernameFromAddress('ana@fmroom.test')).toBeNull()
    expect(usernameFromAddress(null)).toBeNull()
  })
})
