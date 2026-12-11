// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import { messages } from '../src/messages.ts'
import { ProjectTiersView } from '../src/ProjectTiersView.tsx'

const text = messages.projectTiers
const NONE = { ask: null, write: null, review: null }
afterEach(cleanup)

describe('the tier of the model each task of a project of the server runs on', () => {
  it('is chosen task by task by who configures the project, and saved', async () => {
    const saveProjectTiers = vi.fn(async (_id: string, tiers: typeof NONE) => ({
      ok: true as const,
      value: tiers,
    }))
    const api = {
      projectTiers: vi.fn(async () => ({ ok: true as const, value: NONE })),
      saveProjectTiers,
    }
    render(<ProjectTiersView api={api} projectId="aurora" editable />)

    fireEvent.change(await screen.findByLabelText(text.task.write), {
      target: { value: 'strong' },
    })
    fireEvent.click(screen.getByRole('button', { name: text.save }))

    await waitFor(() =>
      expect(saveProjectTiers).toHaveBeenCalledWith('aurora', { ...NONE, write: 'strong' }),
    )
    expect(await screen.findByText(text.saved)).toBeTruthy()
  })

  it('keeps a choice when the page around it is drawn again', async () => {
    const projectTiers = vi.fn(async () => ({ ok: true as const, value: NONE }))
    const saveProjectTiers = vi.fn(async (_id: string, tiers: typeof NONE) => ({
      ok: true as const,
      value: tiers,
    }))
    // The page around passes a new object each time it is drawn, with the same functions.
    const { rerender } = render(
      <ProjectTiersView api={{ projectTiers, saveProjectTiers }} projectId="aurora" editable />,
    )
    fireEvent.change(await screen.findByLabelText(text.task.write), {
      target: { value: 'strong' },
    })
    rerender(
      <ProjectTiersView api={{ projectTiers, saveProjectTiers }} projectId="aurora" editable />,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(projectTiers).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText(text.task.write) as HTMLSelectElement).value).toBe('strong')
  })

  it('is only shown to who works on it without configuring it', async () => {
    const api = {
      projectTiers: async () => ({ ok: true as const, value: { ...NONE, ask: 'strong' as const } }),
      saveProjectTiers: vi.fn(),
    }
    render(<ProjectTiersView api={api} projectId="aurora" editable={false} />)

    const ask = (await screen.findByLabelText(text.task.ask)) as HTMLSelectElement
    expect([ask.value, ask.disabled]).toEqual(['strong', true])
    expect(screen.queryByRole('button', { name: text.save })).toBeNull()
  })

  it('is read and written on the server', async () => {
    const asked: string[] = []
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${String(address)}`)
      return new Response(JSON.stringify(init?.body ? JSON.parse(String(init.body)) : NONE))
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })

    expect(await api.projectTiers?.('aurora')).toEqual({ ok: true, value: NONE })
    expect(await api.saveProjectTiers?.('aurora', { ...NONE, ask: 'standard' })).toEqual({
      ok: true,
      value: { ...NONE, ask: 'standard' },
    })
    expect(asked).toEqual(['GET /api/projects/aurora/model', 'PUT /api/projects/aurora/model'])
  })
})
