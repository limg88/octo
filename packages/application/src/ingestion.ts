import {
  ACQUISITION_MODES,
  type Acquisition,
  type AcquisitionMode,
  type AcquisitionOutcome,
  changesOf,
  DomainError,
  type EvidencePart,
  evidencePathOf,
  IMPORT_SOURCE,
  isConfigurationPath,
  isSha256,
  missingParts,
  type RegisteredEvidence,
} from '@octo/domain'
import type { Acquisitions, EvidenceContents } from './ports.ts'

/** What who publishes says when opening an acquisition. */
export type AcquisitionInput = { source: string; mode: string; period?: string | null | undefined }

/**
 * The one way evidence enters a shared project, whoever publishes. Open, send the parts, confirm:
 * until the confirmation the folder shows what it showed; a part or a whole acquisition sent
 * again changes nothing.
 */
export type Ingestion = {
  /**
   * Opens an acquisition, or finds it again when a new attempt opens it with the same words.
   * `mayConfigure`: who opens may set how Octo works on the project. Only then the acquisition
   * can be an import, the one kind that brings Octo's own settings with the evidence.
   */
  open(
    projectId: string,
    id: string,
    input: AcquisitionInput,
    mayConfigure?: boolean,
  ): Promise<Acquisition>
  /** Receives a part: its content is kept, not shown. `sha256` is what the sender says it is. */
  upload(
    projectId: string,
    id: string,
    part: { path: string; sha256: string },
    content: Uint8Array,
  ): Promise<EvidencePart>
  /**
   * Publishes the acquisition when every part announced was received as announced: the files
   * enter the folder and the register together. Confirmed again, it answers what it did.
   */
  confirm(
    projectId: string,
    id: string,
    expected: readonly Pick<EvidencePart, 'path' | 'sha256'>[],
  ): Promise<AcquisitionOutcome>
  register(projectId: string): Promise<RegisteredEvidence[]>
}

export type IngestionDeps = {
  acquisitions: Acquisitions
  contents: EvidenceContents
  ids: { next(): string }
  clock: { now(): Date }
}

const MAX_NAME_CHARS = 200
const named = (value: string): boolean => value.trim().length > 0 && value.length <= MAX_NAME_CHARS
const isMode = (mode: string): mode is AcquisitionMode =>
  ACQUISITION_MODES.includes(mode as AcquisitionMode)

export function createIngestion(deps: IngestionDeps): Ingestion {
  const { acquisitions, contents } = deps

  async function found(projectId: string, id: string): Promise<Acquisition> {
    const acquisition = await acquisitions.find(projectId, id)
    if (!acquisition) throw new DomainError('acquisition_not_found')
    return acquisition
  }

  return {
    async open(projectId, id, input, mayConfigure = false) {
      if (!named(id) || !named(input.source) || !isMode(input.mode)) {
        throw new DomainError('acquisition_invalid')
      }
      if (input.source === IMPORT_SOURCE && !mayConfigure) throw new DomainError('access_denied')
      const asked: Acquisition = {
        id,
        projectId,
        source: input.source,
        mode: input.mode,
        period: input.period ?? null,
        outcome: null,
      }
      const before = await acquisitions.find(projectId, id)
      if (!before) {
        await acquisitions.open(asked)
        return asked
      }
      // The same id is the same acquisition: with other words it is another one, and a mistake.
      const same =
        before.source === asked.source &&
        before.mode === asked.mode &&
        before.period === asked.period
      if (!same) throw new DomainError('acquisition_invalid', 'opened before with other words')
      return before
    },

    async upload(projectId, id, announced, content) {
      const acquisition = await found(projectId, id)
      const path = evidencePathOf(announced.path)
      if (path === null || !isSha256(announced.sha256)) throw new DomainError('acquisition_invalid')
      // What Octo is configured with enters only with an import, opened by who may configure.
      if (isConfigurationPath(path) && acquisition.source !== IMPORT_SOURCE) {
        throw new DomainError('acquisition_invalid', 'configuration')
      }
      if (acquisition.outcome !== null) {
        // Published already: a new attempt may send again what it sent, and nothing else.
        const sent = (await acquisitions.parts(projectId, id)).find((part) => part.path === path)
        if (sent?.sha256 !== announced.sha256) throw new DomainError('acquisition_invalid')
        return sent
      }
      const kept = await contents.keep(projectId, content)
      // What arrived is not what was announced: the content stays unused and the part is refused.
      if (kept.sha256 !== announced.sha256) throw new DomainError('acquisition_invalid', 'content')
      const part = { path, ...kept }
      await acquisitions.addPart(projectId, id, part)
      return part
    },

    async confirm(projectId, id, expected) {
      const acquisition = await found(projectId, id)
      if (acquisition.outcome !== null) return acquisition.outcome
      const received = await acquisitions.parts(projectId, id)
      const wanted = new Set(expected.map((part) => part.path))
      if (missingParts(expected, received).length > 0) {
        throw new DomainError('acquisition_incomplete')
      }
      // Only what was announced at the confirmation is published, whatever else was sent.
      const parts = received.filter((part) => wanted.has(part.path))
      const { changes, outcome } = changesOf(await acquisitions.register(projectId), parts, () =>
        deps.ids.next(),
      )
      // The folder first: a new attempt after a failure places the same contents again.
      for (const change of changes) await contents.place(projectId, change.path, change.sha256)
      await acquisitions.publish(acquisition, changes, outcome, deps.clock.now())
      return outcome
    },

    register: (projectId) => acquisitions.register(projectId),
  }
}
