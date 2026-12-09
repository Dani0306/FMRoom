// A voice note's peaks (M7): the levels read while recording, grouped into bars, so the list draws
// a note from stored numbers without downloading or decoding it.

export const PEAK_COUNT = 48
/** Silence still shows as a thin bar. */
const FLOOR = 6

/** The loudest level of each of `count` groups, scaled 0–100 against the loudest of all. */
export function toPeaks(levels: number[], count = PEAK_COUNT): number[] {
  if (levels.length === 0) return Array.from({ length: count }, () => FLOOR)
  const bars = Array.from({ length: count }, (_, bar) => {
    const start = Math.floor((bar * levels.length) / count)
    const end = Math.max(start + 1, Math.floor(((bar + 1) * levels.length) / count))
    return Math.max(...levels.slice(start, end))
  })
  const loudest = Math.max(...bars)
  return bars.map((bar) => (loudest > 0 ? Math.max(FLOOR, Math.round((bar / loudest) * 100)) : FLOOR))
}
