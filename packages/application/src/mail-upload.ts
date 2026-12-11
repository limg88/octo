import {
  MAIL_FOLDER,
  type MailMessage,
  mailDocument,
  mailWanted,
  matchRulesOf,
  type ProjectMailRules,
  shortHash,
  UPLOADED_MAIL_FOLDER,
} from '@octo/domain'

/** A file sent from a page, placed where the desktop app would have written it in the folder. */
export type UploadedFile = { path: string; content: string | Uint8Array }

/** Keeps files with the texts of a shared project, as the import of its folder does. */
export type UploadKeeper = (
  projectId: string,
  files: readonly UploadedFile[],
) => Promise<{ added: number; changed: number; unchanged: number }>

export type MailUploadDeps = {
  rules: (projectId: string) => Promise<ProjectMailRules>
  /** Reads a mail as a mail program saves it; throws for what is not one. */
  parse: (bytes: Uint8Array) => Promise<MailMessage>
  keep: UploadKeeper
}

/** What became of a mail sent from a page: taken, or left out by the rules of the project. */
export type MailUploaded = { taken: boolean; subject: string; reason: 'not_wanted' | null }

/**
 * A mail sent to a shared project from a page: matched with the rules of the project, then
 * written as the desktop app writes the mails it reads, and kept with the other texts.
 */
export function createMailUpload(deps: MailUploadDeps) {
  return async (projectId: string, bytes: Uint8Array): Promise<MailUploaded> => {
    const message = await deps.parse(bytes)
    const rules = await deps.rules(projectId)
    if (!mailWanted(message, matchRulesOf(rules))) {
      return { taken: false, subject: message.subject, reason: 'not_wanted' }
    }
    const sentAt = message.sentAt ?? new Date(0)
    const archived = {
      id: shortHash(`${message.subject}\n${sentAt.toISOString()}\n${message.text}`),
      folder: UPLOADED_MAIL_FOLDER,
      receivedAt: sentAt,
    }
    const document = mailDocument(archived, message, { keepQuoted: rules.keepQuoted })
    await deps.keep(projectId, [
      { path: `${MAIL_FOLDER}/${document.relativePath}`, content: document.content },
    ])
    return { taken: true, subject: message.subject, reason: null }
  }
}
