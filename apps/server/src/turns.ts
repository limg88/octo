import { DomainError } from '@octo/domain'

/** Who holds a turn: the reading that runs is theirs. */
export type TurnHolder = { by: string }

/**
 * The turns of the readings a server makes on request: one of a kind for a project at a time,
 * whoever asks. Who finds the turn taken is told (`source_busy`), and can ask whose it is.
 */
export type Turns = {
  take<T>(what: string, projectId: string, by: string, read: () => Promise<T>): Promise<T>
  /** Who is reading now; null when nobody is. */
  running(what: string, projectId: string): TurnHolder | null
}

export function createTurns(): Turns {
  const held = new Map<string, TurnHolder>()
  const turnOf = (what: string, projectId: string): string => `${what}:${projectId}`
  return {
    async take(what, projectId, by, read) {
      const turn = turnOf(what, projectId)
      if (held.has(turn)) throw new DomainError('source_busy', what)
      held.set(turn, { by })
      try {
        return await read()
      } finally {
        held.delete(turn)
      }
    },
    running: (what, projectId) => held.get(turnOf(what, projectId)) ?? null,
  }
}
