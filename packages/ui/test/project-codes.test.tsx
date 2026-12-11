// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import { messages } from '../src/messages.ts'
import { ProjectCodesView } from '../src/ProjectCodesView.tsx'

const text = messages.projectCodes
const NEVER = { timesheets: null, orders: null, economics: null }
afterEach(cleanup)

describe('the codes of a project of the server, and what the remote reader published', () => {
  it('are changed by who configures the project, as the server writes them back', async () => {
    const saveProjectCodes = vi.fn(async () => ({
      ok: true as const,
      value: { codes: ['PRJ000101', 'PRJ000102'] },
    }))
    const api = {
      projectCompany: async () => ({
        ok: true as const,
        value: { codes: ['PRJ000101'], published: NEVER },
      }),
      saveProjectCodes,
    }
    render(<ProjectCodesView api={api} projectId="aurora" editable />)

    const field = await screen.findByLabelText(text.label)
    expect((field as HTMLInputElement).value).toBe('PRJ000101')
    expect(screen.getByText(text.never)).toBeTruthy()
    fireEvent.change(field, { target: { value: 'prj000101, PRJ000102' } })
    fireEvent.click(screen.getByRole('button', { name: text.save }))

    await waitFor(() =>
      expect(saveProjectCodes).toHaveBeenCalledWith('aurora', ['prj000101', 'PRJ000102']),
    )
    expect(await screen.findByText(text.saved)).toBeTruthy()
    expect((field as HTMLInputElement).value).toBe('PRJ000101, PRJ000102')
  })

  it('says when each thing was last published, and who only works on it reads the codes', async () => {
    const api = {
      projectCompany: async () => ({
        ok: true as const,
        value: {
          codes: ['PRJ000101'],
          published: { timesheets: '2026-12-10T08:00:00.000Z', orders: null, economics: null },
        },
      }),
      saveProjectCodes: vi.fn(),
    }
    render(<ProjectCodesView api={api} projectId="aurora" editable={false} />)

    expect(await screen.findByText(/Timesheet: 10\/12\/2026/)).toBeTruthy()
    expect(screen.getByText(/Ordini: mai/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: text.save })).toBeNull()
  })

  it('is read and written on the server', async () => {
    const asked: string[] = []
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${String(address)} ${init?.body ?? ''}`.trim())
      return new Response(JSON.stringify({ codes: ['PRJ000101'], published: NEVER }))
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })
    await api.projectCompany?.('aurora')
    await api.saveProjectCodes?.('aurora', ['PRJ000101'])
    expect(asked).toEqual([
      'GET /api/projects/aurora/company',
      'PUT /api/projects/aurora/codes {"codes":["PRJ000101"]}',
    ])
  })
})
