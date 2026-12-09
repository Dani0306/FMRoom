/** Joins class names, skipping empty ones. Components use it to add layout classes only. */
export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}
