import { describe, expect, it } from 'vitest'
import { AVATAR_HUES, avatarHue } from './avatar-hue.ts'

describe('avatarHue', () => {
  it('is the same for the same id', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    expect(avatarHue(id)).toBe(avatarHue(id))
  })

  it('is between 1 and 12, for an empty key too', () => {
    for (const key of ['', 'a', 'Ana', '22222222-2222-4222-8222-222222222222', '🎧']) {
      const hue = avatarHue(key)
      expect(hue).toBeGreaterThanOrEqual(1)
      expect(hue).toBeLessThanOrEqual(AVATAR_HUES)
    }
  })

  it('spreads random ids over every color', () => {
    const counts = new Array<number>(AVATAR_HUES + 1).fill(0)
    for (let i = 0; i < 1200; i++) counts[avatarHue(crypto.randomUUID())]!++
    for (let hue = 1; hue <= AVATAR_HUES; hue++) {
      expect(counts[hue]).toBeGreaterThan(50)
      expect(counts[hue]).toBeLessThan(160)
    }
  })

  it('tells the three seeded people apart', () => {
    const hues = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'].map(avatarHue)
    expect(new Set(hues).size).toBe(3)
  })
})
