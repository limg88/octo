import { useEffect, useRef } from 'react'

/** What a section is told about the thing open in it, and how it tells when that changes. */
export type ItemAt = {
  /** What the address names inside the section; null: nothing. Absent: nobody keeps an address. */
  at?: string | null | undefined
  /** Told what is open now, so that the address names it. */
  onAt?: ((item: string | null) => void) | undefined
}

/**
 * Keeps what a section has open in step with the address: what the address names is opened
 * (a reload, the back button, a link), and what the person opens is told back.
 */
export function useItemAt(
  { at, onAt }: ItemAt,
  open: string | null,
  setOpen: (item: string | null) => void,
): void {
  const now = useRef(open)
  now.current = open
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the address moving opens something.
  useEffect(() => {
    if (at !== undefined && at !== now.current) setOpen(at)
  }, [at])
  /** What was open at the last look: the section opening is not a change to tell. */
  const before = useRef(open)
  // biome-ignore lint/correctness/useExhaustiveDependencies: only what is open changing is told.
  useEffect(() => {
    if (before.current === open) return
    before.current = open
    if (at !== undefined && open !== at) onAt?.(open)
  }, [open])
}
