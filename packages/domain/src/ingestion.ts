import { OCTO_FOLDER } from './extracted-document.ts'
import { FEED_NOTE_FILE } from './feeds.ts'
import { MEETING_META_FILE } from './meetings/model.ts'

/**
 * How evidence enters a shared project: whoever publishes (the desktop app, a remote reader, an
 * upload) opens an acquisition, sends its parts and confirms. Nothing is seen before the
 * confirmation; the same acquisition sent again changes nothing.
 */
export const ACQUISITION_MODES = ['full', 'partial'] as const
/** `partial`: what is not in the acquisition is simply not said, never taken as removed. */
export type AcquisitionMode = (typeof ACQUISITION_MODES)[number]

/** How an acquisition ended: what it brought that was not there, what it changed, what it found equal. */
export type AcquisitionOutcome = { added: number; changed: number; unchanged: number }

export type Acquisition = {
  /** Chosen by who publishes: a new attempt of the same acquisition uses it again. */
  id: string
  projectId: string
  /** Where the parts come from, as who publishes names it: an import, a feed, a reader. */
  source: string
  mode: AcquisitionMode
  /** The period the acquisition is about, when its source has one. */
  period: string | null
  /** Null until it is confirmed. */
  outcome: AcquisitionOutcome | null
}

/** A file of an acquisition: where it goes in the folder of the project and what it contains. */
export type EvidencePart = { path: string; sha256: string; size: number }

/** A file of the folder of a project as the register knows it now. */
export type RegisteredEvidence = EvidencePart & {
  /** Stable for the file at that path, whatever its content becomes. */
  id: string
  /** 1 for the first content, one more at every content that differs. */
  revision: number
  /** Who it may be shown to; absent: the people of the company only. */
  class?: string | undefined
  /** The source of the acquisition that brought the content in sight. */
  source?: string | undefined
}

/** The source the remote reader of the company system publishes as. */
export const COMPANY_SOURCE = 'dwsi'

/** The notes Octo writes beside what it reads: how a reading went, never what was read. */
const OWN_NOTES: readonly string[] = [FEED_NOTE_FILE, MEETING_META_FILE]

/**
 * True for a file nobody may say is for the client: a note Octo writes for itself, or what the
 * company system says (costs, hours, orders), whatever class its text was read with.
 */
export function neverForClient(file: { path: string; source?: string | undefined }): boolean {
  const name = file.path.slice(file.path.lastIndexOf('/') + 1)
  return OWN_NOTES.includes(name) || file.source === COMPANY_SOURCE
}

/** A file of a project and who it may be shown to; absent: the people of the company only. */
export type ClassifiedFile = {
  path: string
  class?: string | undefined
  /** The title of the text read from the file, when there is one: what a person finds it by. */
  title?: string | undefined
}

/** A revision an acquisition adds to the register. */
export type EvidenceChange = RegisteredEvidence & { isNew: boolean }

/** The acquisition that brings a whole project that lived on a computer, its settings included. */
export const IMPORT_SOURCE = 'import'

/**
 * True for a path of what Octo itself is configured with in a project: its hidden folders under
 * `_octo/` (the settings the server reads, the scripts it runs). Evidence never goes there: a
 * source that publishes for a project must not be able to change how the server works on it.
 */
export function isConfigurationPath(path: string): boolean {
  const [first, second = ''] = path.split('/')
  if (first?.toLowerCase() !== OCTO_FOLDER) return false
  return second.startsWith('.')
}

const SHA256 = /^[0-9a-f]{64}$/
const MAX_PATH_CHARS = 1024

export const isSha256 = (value: string): boolean => SHA256.test(value)

/**
 * A path of a part as the folder of a project takes it: from the folder, with `/` between its
 * parts; null for anything that could leave the folder or name no file.
 */
export function evidencePathOf(path: string): string | null {
  if (path.length === 0 || path.length > MAX_PATH_CHARS) return null
  if (path.includes('\\') || path.includes('\0') || path.startsWith('/')) return null
  const segments = path.split('/')
  const safe = segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..')
  return safe ? path : null
}

/** The parts expected that were not received as they were announced, by path. */
export function missingParts(
  expected: readonly Pick<EvidencePart, 'path' | 'sha256'>[],
  received: readonly EvidencePart[],
): string[] {
  const held = new Map(received.map((part) => [part.path, part.sha256]))
  return expected.filter((part) => held.get(part.path) !== part.sha256).map((part) => part.path)
}

/**
 * What publishing some parts does to the register: a path not known is a new evidence, a known
 * one with another content a new revision, the same content nothing.
 */
export function changesOf(
  current: readonly RegisteredEvidence[],
  parts: readonly EvidencePart[],
  newId: () => string,
): { changes: EvidenceChange[]; outcome: AcquisitionOutcome } {
  const known = new Map(current.map((evidence) => [evidence.path, evidence]))
  const changes: EvidenceChange[] = []
  let unchanged = 0
  for (const part of parts) {
    const before = known.get(part.path)
    if (before?.sha256 === part.sha256) unchanged += 1
    else {
      changes.push({
        ...part,
        id: before?.id ?? newId(),
        revision: (before?.revision ?? 0) + 1,
        isNew: before === undefined,
      })
    }
  }
  const added = changes.filter((change) => change.isNew).length
  return { changes, outcome: { added, changed: changes.length - added, unchanged } }
}
