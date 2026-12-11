// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import { messages } from '../src/messages.ts'
import { NewSharedProjectDialog } from '../src/ProjectDialogs.tsx'

const text = messages.newSharedProject
afterEach(cleanup)

describe('a project made from a page of the server', () => {
  it('is asked with its name, its codes and, if there is one, the archive of its folder', async () => {
    const onCreate = vi.fn()
    render(<NewSharedProjectDialog error={null} onClose={() => {}} onCreate={onCreate} />)
    const create = screen.getByRole('button', { name: text.create })
    expect((create as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText(text.name), { target: { value: ' Cirro ' } })
    // Without a code the company system could never say whose the project is.
    expect((create as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(text.codes), {
      target: { value: 'PRJ000909, PRJ000910 ,' },
    })
    const archive = new File(['zip'], 'cirro.zip', { type: 'application/zip' })
    fireEvent.change(screen.getByLabelText(text.archive), { target: { files: [archive] } })
    fireEvent.click(create)

    expect(onCreate).toHaveBeenCalledWith('Cirro', ['PRJ000909', 'PRJ000910'], archive)
  })

  it('is sent to the server, and the archive after it, as a zip', async () => {
    const asked: Array<{ path: string; type: string | null; body: unknown }> = []
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      asked.push({ path: String(address), type: headers.get('content-type'), body: init?.body })
      const made = { id: 'cirro-1', name: 'Cirro', codes: ['PRJ000909'] }
      const report = { added: 3, changed: 0, unchanged: 1, skipped: [{ path: 'x', reason: 'y' }] }
      return new Response(JSON.stringify(String(address).endsWith('/import') ? report : made), {
        status: String(address).endsWith('/import') ? 200 : 201,
      })
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })

    const made = await api.createSharedProject?.('Cirro', ['PRJ000909'])
    expect(made).toEqual({
      ok: true,
      value: { id: 'cirro-1', name: 'Cirro', folder: '', addedAt: '', shared: true, role: 'owner' },
    })
    const archive = new Blob(['zip'])
    await waitFor(async () =>
      expect(await api.importArchive?.('cirro-1', archive)).toEqual({
        ok: true,
        value: { added: 3, changed: 0, unchanged: 1, skipped: 1 },
      }),
    )
    expect(asked.map(({ path, type }) => [path, type])).toEqual([
      ['/api/projects', 'application/json'],
      ['/api/projects/cirro-1/import', 'application/zip'],
    ])
    expect(asked[1]?.body).toBe(archive)
  })
})
