import { allows, type Role } from './access/access.ts'
import { isUncitablePath } from './question.ts'

/** Who a piece of evidence may be shown to: the people of the company only, or the client too. */
export const EVIDENCE_CLASSES = ['interna', 'cliente'] as const
export type EvidenceClass = (typeof EVIDENCE_CLASSES)[number]

/** What a run of the model may reach of a project. */
export type RunReach = {
  /** The role of who asks: they are never answered from what they may not consult. */
  role: Role
  /** Who the result is for: a result for the client is never made from internal evidence. */
  destination: EvidenceClass
  /** The folders of the project its owner keeps from the provider, as paths from its folder. */
  unsendable?: readonly string[]
}

const under = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`)

/**
 * True when a file of the project is kept out of a run. Each rule is enough by itself: who asks
 * may not consult it; it is in a folder that is never a source (the private one, the settings,
 * the history of who brought the project); its owner keeps it from the provider; it is internal
 * and the result is for the client. A file with no known class is internal.
 */
export function excludedFromRun(
  path: string,
  evidenceClass: string | undefined,
  reach: RunReach,
): boolean {
  if (!allows(reach.role, 'project.work')) return true
  if (isUncitablePath(path)) return true
  if ((reach.unsendable ?? []).some((folder) => under(path, folder))) return true
  return reach.destination === 'cliente' && evidenceClass !== 'cliente'
}
