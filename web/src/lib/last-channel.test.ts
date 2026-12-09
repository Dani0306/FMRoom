import { afterEach, describe, expect, it } from 'vitest'
import { clearLastChannel, getLastChannel, homeTarget, setLastChannel } from './last-channel.ts'

afterEach(() => localStorage.clear())

describe('last channel', () => {
  it('is remembered and forgotten', () => {
    expect(getLastChannel()).toBeNull()
    setLastChannel('abc')
    expect(getLastChannel()).toBe('abc')
    clearLastChannel()
    expect(getLastChannel()).toBeNull()
  })
})

describe('where / goes', () => {
  it('opens the last channel', () => {
    expect(homeTarget('abc')).toEqual({ to: '/c/$channelId', params: { channelId: 'abc' } })
  })

  it('opens Browse when there is no last channel', () => {
    expect(homeTarget(null)).toEqual({ to: '/browse' })
  })
})
