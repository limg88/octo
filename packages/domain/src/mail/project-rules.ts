import { OCTO_FOLDER } from '../extracted-document.ts'
import type { MailRules } from './match.ts'

/**
 * Which mails sent to a shared project are of it: words, phrases, addresses or `@domain` (none:
 * every mail), senders never taken, and whether a mail keeps the messages quoted under it.
 */
export type ProjectMailRules = {
  keywords: string[]
  excludeSenders: string[]
  keepQuoted: boolean
}

export const NO_MAIL_RULES: ProjectMailRules = {
  keywords: [],
  excludeSenders: [],
  keepQuoted: false,
}
/** Where the mails of a project are, inside its folder: as the desktop app writes them. */
export const MAIL_FOLDER = `${OCTO_FOLDER}/posta`
/** The folder a mail sent from a page is said to be filed in. */
export const UPLOADED_MAIL_FOLDER = 'Caricata dal web'

const MAX_RULES = 200
const MAX_RULE_CHARS = 200

const cleanList = (value: unknown): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim().slice(0, MAX_RULE_CHARS))
            .filter((item) => item !== ''),
        ),
      ].slice(0, MAX_RULES)
    : []

/** The rules as they are kept: what is not a rule is left out, never guessed. */
export function cleanProjectMailRules(value: unknown): ProjectMailRules {
  if (typeof value !== 'object' || value === null) return NO_MAIL_RULES
  const rules = value as Record<string, unknown>
  return {
    keywords: cleanList(rules.keywords),
    excludeSenders: cleanList(rules.excludeSenders),
    keepQuoted: rules.keepQuoted === true,
  }
}

/** The rules a mail is matched with: a mail sent from a page has no folder to choose by. */
export const matchRulesOf = (rules: ProjectMailRules): MailRules => ({
  keywords: rules.keywords,
  folders: [],
  excludeSenders: rules.excludeSenders,
})
