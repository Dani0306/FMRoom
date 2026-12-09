import { describe, expect, it } from 'vitest'
import { formatDuration } from '@/lib/format.ts'
import { fileFor, pickRecordingType } from './formats.ts'
import { toPeaks } from './peaks.ts'
import { errorKind } from './recorder.ts'

describe('the recording format', () => {
  it('MP4 with AAC first, which every target plays; WebM/Opus only where MP4 is not made', () => {
    expect(pickRecordingType(() => true)).toBe('audio/mp4;codecs=mp4a.40.2')
    expect(pickRecordingType((type) => type.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
    expect(pickRecordingType(() => false)).toBeNull()
    expect(fileFor('audio/mp4;codecs=mp4a.40.2')).toEqual({ extension: 'm4a', mimeType: 'audio/mp4' })
    expect(fileFor('audio/webm;codecs=opus')).toEqual({ extension: 'webm', mimeType: 'audio/webm' })
  })
})

describe('toPeaks', () => {
  it('48 bars, the loudest of each group, scaled to the loudest', () => {
    const levels = Array.from({ length: 480 }, (_, index) => (index < 240 ? 0.1 : 0.4))
    const peaks = toPeaks(levels)
    expect(peaks).toHaveLength(48)
    expect(peaks[0]).toBe(25)
    expect(peaks[47]).toBe(100)
  })
  it('silence still shows as thin bars; a short note still has 48', () => {
    expect(new Set(toPeaks([]))).toEqual(new Set([6]))
    expect(toPeaks([0, 0, 0])).toHaveLength(48)
    expect(toPeaks([0.2, 0.05])).toHaveLength(48)
  })
})

describe('durations and refusals', () => {
  it('reads as minutes and seconds', () => {
    expect(formatDuration(3_400)).toBe('0:03')
    expect(formatDuration(299_600)).toBe('5:00')
    expect(formatDuration(65_000)).toBe('1:05')
  })
  it('says why the browser refused', () => {
    expect(errorKind({ name: 'NotAllowedError' })).toBe('denied')
    expect(errorKind({ name: 'SecurityError' })).toBe('denied')
    expect(errorKind({ name: 'NotFoundError' })).toBe('noDevice')
    expect(errorKind(new Error('x'))).toBe('unknown')
  })
})
