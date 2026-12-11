// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import { messages } from '../src/messages.ts'
import { TextsUploadView } from '../src/TextsUploadView.tsx'

const text = messages.textsUpload
afterEach(cleanup)
const ok = <T,>(value: T) => ({ ok: true as const, value })

describe('documents and meetings of a project of the server, sent from a page', () => {
  it('sends each document and says what became of it', async () => {
    const uploadDocument = vi
      .fn()
      .mockResolvedValueOnce(ok({ name: 'Offerta.pdf', warnings: [] }))
      .mockResolvedValueOnce({ ok: false as const, code: 'upload_exists' as const })
    render(<TextsUploadView api={{ uploadDocument, uploadMeeting: vi.fn() }} projectId="aurora" />)

    const files = ['Offerta.pdf', 'Piano.docx'].map((name) => new File(['x'], name))
    fireEvent.change(screen.getByLabelText(text.documents), { target: { files } })

    expect(await screen.findByText(text.documentTaken('Offerta.pdf'))).toBeTruthy()
    expect(await screen.findByText(/Piano\.docx: Il progetto ha già questo testo/)).toBeTruthy()
  })

  it('sends a meeting with its title, day and text, read from the file chosen', async () => {
    const uploadMeeting = vi.fn(async () => ok({ folder: '2026-12-10_avanzamento' }))
    render(<TextsUploadView api={{ uploadDocument: vi.fn(), uploadMeeting }} projectId="aurora" />)

    fireEvent.change(screen.getByLabelText(text.meetingTitle), { target: { value: 'Avanzamento' } })
    fireEvent.change(screen.getByLabelText(text.meetingDay), { target: { value: '2026-12-10' } })
    const file = new File(['Carla: confermato.'], 'trascrizione.txt', { type: 'text/plain' })
    fireEvent.change(screen.getByLabelText(text.meetingFile), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: text.meetingSend }))

    await waitFor(() =>
      expect(uploadMeeting).toHaveBeenCalledWith('aurora', {
        title: 'Avanzamento',
        day: '2026-12-10',
        kind: 'transcript',
        text: 'Carla: confermato.',
      }),
    )
    expect(await screen.findByText(text.meetingTaken('Avanzamento'))).toBeTruthy()
  })

  it('sends a document as it is, with its name', async () => {
    const asked: string[] = []
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      asked.push(`${init?.method} ${String(address)} ${headers['content-type']}`)
      return new Response(JSON.stringify({ name: 'Offerta finale.pdf', warnings: [] }))
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })
    await api.uploadDocument?.('aurora', new File(['x'], 'Offerta finale.pdf'))
    expect(asked).toEqual([
      'POST /api/projects/aurora/documents?name=Offerta%20finale.pdf application/octet-stream',
    ])
  })
})
