import { DomainError } from './errors.ts'

/** Who wrote something of the state the people of a project share. */
export type Author = { id: string; name: string }

/** A record of the shared state as it is now: every writing gives it the next version. */
export type Versioned<T> = {
  id: string
  value: T
  /** 1 at the first writing, one more at each. */
  version: number
  author: Author
  /** When it was written, as an instant. */
  at: string
}

/**
 * How a version came to be: written on the version its author had read, or chosen by a person
 * who was shown two versions. `chose_theirs` writes nothing new: it records the choice.
 * `removed` is the last line of a record taken away: who did it, and what it was.
 */
export const WRITING_KINDS = ['written', 'chose_mine', 'chose_theirs', 'removed'] as const
export type WritingKind = (typeof WRITING_KINDS)[number]

/** A line of the history of a record: who wrote or chose, and over whose version. */
export type HistoryEntry<T> = Versioned<T> & {
  how: WritingKind
  /** For a choice: who wrote the version the person was shown beside their own. */
  over: Author | null
}

/** Two versions of the same record: the one in the store, and what the person meant to write. */
export type Conflict<T> = { id: string; theirs: Versioned<T>; mine: T }

/**
 * Somebody wrote the record after the person read it. Nothing was written: the person is shown
 * both versions and chooses which one stays.
 */
export class ConflictError<T> extends DomainError {
  readonly conflict: Conflict<T>

  constructor(conflict: Conflict<T>) {
    super('conflict', conflict.id)
    this.name = 'ConflictError'
    this.conflict = conflict
  }
}

export function isConflictError(error: unknown): error is ConflictError<unknown> {
  return error instanceof ConflictError
}
