import { describe, expect, it } from 'vitest'
import { pictureBox } from '../picture-box.ts'
import { extensionOf } from './prepare.ts'
import { MAX_BYTES, sortOut } from './limits.ts'

const file = (name: string, size: number) => ({ name, size }) as File

describe('sortOut', () => {
  it('takes files up to 10, and refuses one over 25 MB by name, before any upload', () => {
    const { accepted, refused } = sortOut(0, [file('a.pdf', 10), file('grande.mov', MAX_BYTES + 1)])
    expect(accepted.map((f) => f.name)).toEqual(['a.pdf'])
    expect(refused).toEqual([{ kind: 'tooBig', name: 'grande.mov' }])
  })
  it('an eleventh file is refused, once, whatever else came with it', () => {
    const { accepted, refused } = sortOut(9, [file('a', 1), file('b', 1), file('c', 1)])
    expect(accepted.map((f) => f.name)).toEqual(['a'])
    expect(refused).toEqual([{ kind: 'tooMany' }])
  })
  it('exactly 25 MB is allowed', () => {
    expect(sortOut(0, [file('justo.bin', MAX_BYTES)]).accepted).toHaveLength(1)
  })
})

describe('sizes and names', () => {
  it("a picture's box keeps its shape within 320 × 320, never enlarged", () => {
    expect(pictureBox(1600, 1200)).toEqual({ width: 320, height: 240 })
    expect(pictureBox(900, 3000)).toEqual({ width: 96, height: 320 })
    expect(pictureBox(100, 50)).toEqual({ width: 100, height: 50 })
  })
  it('a stored file keeps a plain extension of its name, else bin', () => {
    expect(extensionOf('Contrato FINAL.PDF')).toBe('pdf')
    expect(extensionOf('sin-extension')).toBe('bin')
    expect(extensionOf('raro.ext;rm')).toBe('bin')
  })
})
