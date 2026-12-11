import {
  type MailMessage,
  NO_MAIL_RULES,
  type ProjectMailRules,
  UPLOADED_MAIL_FOLDER,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createMailUpload } from '../src/index.ts'

const MESSAGE: MailMessage = {
  messageId: 'uno@cliente.example',
  subject: 'Collaudo di Aurora',
  from: { name: 'Carla Bianchi', email: 'carla@cliente.example' },
  to: [{ name: '', email: 'pm@example.test' }],
  cc: [],
  sentAt: new Date('2026-11-10T10:00:00.000Z'),
  text: 'Confermato per giovedì.',
  attachments: [],
  calendarMethod: null,
}
const REPORT = { added: 1, changed: 0, unchanged: 0 }

function setup(rules: ProjectMailRules = NO_MAIL_RULES) {
  const kept: Array<{ projectId: string; path: string; content: string | Uint8Array }> = []
  const upload = createMailUpload({
    rules: async () => rules,
    parse: async () => MESSAGE,
    keep: async (projectId, files) => {
      for (const file of files) kept.push({ projectId, ...file })
      return REPORT
    },
  })
  return { upload, kept }
}

describe('a mail sent to a shared project from a page', () => {
  it('is written as the desktop app writes its mails, and kept with the texts of the project', async () => {
    const { upload, kept } = setup()
    const taken = await upload('aurora', new Uint8Array())

    expect(taken).toEqual({ taken: true, subject: 'Collaudo di Aurora', reason: null })
    expect(kept).toHaveLength(1)
    const [file] = kept
    expect(file?.path).toMatch(
      /^_octo\/posta\/2026-11\/2026-11-10_1000_collaudo-di-aurora_\w+\.md$/,
    )
    expect(file?.content).toContain('oggetto: "Collaudo di Aurora"')
    expect(file?.content).toContain(`cartella: "${UPLOADED_MAIL_FOLDER}"`)
  })

  it('is left out, and says why, when the rules of the project do not want it', async () => {
    const excluded = setup({ ...NO_MAIL_RULES, excludeSenders: ['Carla@Cliente.example'] })
    expect(await excluded.upload('aurora', new Uint8Array())).toEqual({
      taken: false,
      subject: 'Collaudo di Aurora',
      reason: 'not_wanted',
    })
    expect(excluded.kept).toEqual([])

    const elsewhere = setup({ ...NO_MAIL_RULES, keywords: ['Borea'] })
    expect((await elsewhere.upload('aurora', new Uint8Array())).taken).toBe(false)
    const about = setup({ ...NO_MAIL_RULES, keywords: ['@cliente.example'] })
    expect((await about.upload('aurora', new Uint8Array())).taken).toBe(true)
  })
})
