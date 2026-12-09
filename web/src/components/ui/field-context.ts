import { createContext, useContext } from 'react'

export type FieldContextValue = { id: string; describedBy: string | undefined; invalid: boolean }
export const FieldContext = createContext<FieldContextValue | null>(null)

/** The ids an input inside a Field needs; empty outside one. */
export function useField(): Partial<FieldContextValue> {
  return useContext(FieldContext) ?? {}
}
