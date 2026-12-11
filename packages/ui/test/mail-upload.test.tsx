// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import { MailUploadView } from '../src/MailUploadView.tsx'
import { messages } from '../src/messages.ts'

const text = messages.mailUpload
const RULES = { keywords: ['Aurora'], excludeSenders: [], keepQuoted: false }
afterEach(cleanup)

const ok = <T,>(value: T) => ({ ok: true as const, value })

describe('the mail of a project of the server, sent from a page', () => {
  it('sends each file, says what the rules of the project did with it, and saves the rules', async () => {
    const uploadMail = vi
      .fn()
      .mockResolvedValueOnce(ok({ taken: true, subject: 'Collaudo', reason: null }))
      .mockResolvedValueOnce(ok({ taken: false, subject: 'Pubblicità', reason: 'not_wanted' }))
      .mockResolvedValueOnce({ ok: false as const, code: 'mail_invalid' as const })
    const saveMailRules = vi.fn(async (_id: string, rules: typeof RULES) => ok(rules))
    const api = { mailRules: async () => ok(RULES), saveMailRules, uploadMail }
    render(<MailUploadView api={api} projectId="aurora" editable />)

    const words = await screen.findByLabelText(text.keywords)
    expect((words as HTMLTextAreaElement).value).toBe('Aurora')
    const files = ['uno.eml', 'due.eml', 'tre.eml'].map(
      (name) => new File(['x'], name, { type: 'message/rfc822' }),
    )
    fireEvent.change(screen.getByLabelText(text.files), { target: { files } })

    expect(await screen.findByText(text.taken('uno.eml', 'Collaudo'))).toBeTruthy()
    expect(await screen.findByText(text.notWanted('due.eml', 'Pubblicità'))).toBeTruthy()
    expect(await screen.findByText(/tre\.eml: Il file non è una mail leggibile/)).toBeTruthy()
    expect(uploadMail).toHaveBeenCalledTimes(3)

    fireEvent.change(words, { target: { value: 'Aurora\n@cliente.example' } })
    fireEvent.click(screen.getByLabelText(text.keepQuoted))
    fireEvent.click(screen.getByRole('button', { name: text.save }))
    await waitFor(() =>
      expect(saveMailRules).toHaveBeenCalledWith('aurora', {
        keywords: ['Aurora', '@cliente.example'],
        excludeSenders: [],
        keepQuoted: true,
      }),
    )
  })

  it('lets who only works on the project send mail, and read the rules without changing them', async () => {
    const api = { mailRules: async () => ok(RULES), saveMailRules: vi.fn(), uploadMail: vi.fn() }
    render(<MailUploadView api={api} projectId="aurora" editable={false} />)
    await screen.findByLabelText(text.files)
    expect((screen.getByLabelText(text.keywords) as HTMLTextAreaElement).readOnly).toBe(true)
    expect(screen.queryByRole('button', { name: text.save })).toBeNull()
  })

  it('is sent to the server as a mail program saves it', async () => {
    const asked: string[] = []
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      asked.push(`${init?.method} ${String(address)} ${headers['content-type']}`)
      return new Response(JSON.stringify({ taken: true, subject: 'Collaudo', reason: null }))
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })
    const sent = await api.uploadMail?.('aurora', new File(['x'], 'uno.eml'))
    expect(sent).toEqual(ok({ taken: true, subject: 'Collaudo', reason: null }))
    expect(asked).toEqual(['POST /api/projects/aurora/mail message/rfc822'])
  })
})
