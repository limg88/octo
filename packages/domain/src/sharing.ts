import { OCTO_FOLDER, STATE_FOLDER } from './extracted-document.ts'
import { documentHeader } from './mail/document.ts'
import type { MailRules } from './mail/match.ts'
import { HISTORY_FOLDER } from './question.ts'

/** What of a project never leaves the computer: what is of the person, not of the project. */
const NEVER_SHARED = [HISTORY_FOLDER, STATE_FOLDER, `${OCTO_FOLDER}/.lavori`] as const

/** What a system or a tool leaves in a folder: never part of a project. */
const NOT_OF_THE_PROJECT = new Set([
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
  '.git',
  'node_modules',
])

const under = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`)
const lower = (text: string): string => text.toLocaleLowerCase('it')
const ADDRESS = /[^\s<>,;"]+@[^\s<>,;"]+/g

/** A mail of the memory as the sharing needs it: where it was filed and who it was among. */
export type MailChannel = { folder: string; addresses: string[]; subject: string; from: string }

/** What a mail file says of its channel; null for a file that is not a mail of the memory. */
export function mailChannelOf(content: string): MailChannel | null {
  const header = documentHeader(content)
  const folder = header?.fields.get('cartella')
  if (!header || folder === undefined) return null
  const people = ['da', 'a', 'cc'].map((field) => header.fields.get(field) ?? '').join(', ')
  return {
    folder,
    addresses: (people.match(ADDRESS) ?? []).map(lower),
    subject: header.fields.get('oggetto') ?? '',
    from: header.fields.get('da') ?? '',
  }
}

/**
 * True when a mail came through a channel the PM dedicated to the project: a mail folder the
 * settings name, or an address or a domain they name. A mail the rules found by a word alone is
 * not: it may be personal, and goes to the server only when the PM says so.
 */
export function fromDedicatedChannel(mail: MailChannel, rules: MailRules): boolean {
  const inFolder = rules.folders.some((name) => under(lower(mail.folder), lower(name)))
  const named = rules.keywords.filter((keyword) => keyword.includes('@')).map(lower)
  const withAddress = mail.addresses.some((address) =>
    named.some((keyword) =>
      keyword.startsWith('@') ? address.endsWith(keyword) : address === keyword,
    ),
  )
  return inFolder || withAddress
}

/**
 * True for a file of a project that never goes to the server: what is of the person (their
 * history, the state of this computer, what they are working on) and what a system or a tool
 * leaves in a folder. Everything else may go, but for the mail: that is decided by what the
 * file is, not by where it lies (`mailChannelOf`).
 */
export function neverShared(path: string): boolean {
  if (path.split('/').some((part) => NOT_OF_THE_PROJECT.has(part))) return true
  return NEVER_SHARED.some((folder) => under(path, folder))
}

/** Rules that name no channel: with them no mail goes by itself. */
export const NO_MAIL_CHANNELS: MailRules = { keywords: [], folders: [], excludeSenders: [] }
