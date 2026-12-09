// Shared classes for things that float above the page: one surface, one shadow, one motion.
export const floatingSurface = 'rounded-overlay border border-divider bg-surface-raised text-text shadow-overlay outline-none'

/** Fades and scales from the anchor in, and back out: opacity and transform only. */
export const popMotion =
  'origin-(--transform-origin) transition-[opacity,scale] duration-(--duration-fast) ease-out ' +
  'data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0'

export const backdrop =
  'fixed inset-0 bg-scrim transition-opacity duration-(--duration) ease-out data-starting-style:opacity-0 data-ending-style:opacity-0'

/** A row in a menu or list: a 44 px target, highlighted by keyboard or pointer. */
export const listItem =
  'flex min-h-11 cursor-default items-center gap-3 rounded-control px-3 text-body outline-none select-none ' +
  'data-highlighted:bg-surface-hover data-disabled:opacity-45'
