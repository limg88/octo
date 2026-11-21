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

/** How a file of a project stands toward the server. */
export type Shareable = 'yes' | 'never' | 'mail'

/**
 * Whether a file of a project may go to the server: never what is of the person (their history,
 * the state of this computer, what they are working on); a file of the mail folder only by the
 * rule of the mail; everything else of the project, yes.
 */
export function shareableKind(path: string, mailFolder: string | null): Shareable {
  const parts = path.split('/')
  if (parts.some((part) => NOT_OF_THE_PROJECT.has(part))) return 'never'
  if (NEVER_SHARED.some((folder) => under(path, folder))) return 'never'
  return mailFolder !== null && under(path, mailFolder) ? 'mail' : 'yes'
}
