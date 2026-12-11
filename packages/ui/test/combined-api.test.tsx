// @vitest-environment jsdom
import type { AgentProgress } from '@octo/application'
import type { Project } from '@octo/domain'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AskStanding, OctoApi, ServerBridge } from '../src/api.ts'
import { createBridgedFetch, createCombinedApi, isSharedId } from '../src/combined-api.ts'
import { messages } from '../src/messages.ts'
import { SharingPanel } from '../src/SharingPanel.tsx'

afterEach(cleanup)

const ok = <T,>(value: T) => ({ ok: true as const, value })
const local: Project = { id: 'p-1', name: 'Boreale', folder: '/progetti/Boreale', addedAt: '' }
const shared: Project = { id: 'aurora', name: 'Aurora', folder: '', addedAt: '' }

function apis() {
  const heard: Record<'here' | 'there', Array<(projectId: string, step: AgentProgress) => void>> = {
    here: [],
    there: [],
  }
  const api = (name: 'here' | 'there', projects: Project[]) =>
    ({
      listProjects: vi.fn(async () => ok(projects)),
      todayView: vi.fn(async (projectId: string) => ok({ from: name, projectId })),
      session: vi.fn(async () => ok({ identity: null, configured: true, from: name })),
      onProgress: (listener: (projectId: string, step: AgentProgress) => void) => {
        heard[name].push(listener)
        return () => {
          heard[name] = heard[name].filter((other) => other !== listener)
        }
      },
    }) as unknown as OctoApi
  // As a desktop window is given it: frozen, so nothing of it can be answered in its place.
  const here = Object.freeze(api('here', [local]))
  const there = api('there', [shared])
  return { here, there, heard, combined: createCombinedApi(here, there) }
}

describe('the projects of this computer and those of the server, in one list', () => {
  it('lists both, and marks those of the server', async () => {
    const { combined } = apis()

    expect(await combined.listProjects()).toEqual(
      ok([local, { ...shared, id: 'server:aurora', shared: true }]),
    )
    expect(isSharedId('server:aurora')).toBe(true)
    expect(isSharedId('p-1')).toBe(false)
  })

  it('can be waited for: it is not taken for a promise', async () => {
    const { combined } = apis()

    // The window waits for its api before it draws anything.
    const waited = await Promise.resolve(combined)

    expect(await waited.listProjects()).toMatchObject({ ok: true })
  })

  it('keeps the projects of this computer when the server does not answer', async () => {
    const { here, there } = apis()
    there.listProjects = vi.fn(async () => ({ ok: false as const, code: 'not_signed_in' as const }))

    expect(await createCombinedApi(here, there).listProjects()).toEqual(ok([local]))
  })

  it('asks the server of what is of a shared project, and this computer of everything else', async () => {
    const { combined, here, there } = apis()

    expect(await combined.todayView('server:aurora')).toEqual(
      ok({ from: 'there', projectId: 'aurora' }),
    )
    expect(await combined.todayView('p-1')).toEqual(ok({ from: 'here', projectId: 'p-1' }))
    expect(await combined.session()).toMatchObject({ value: { from: 'here' } })
    expect(there.todayView).toHaveBeenCalledTimes(1)
    expect(here.todayView).toHaveBeenCalledTimes(1)
  })

  it('tells what both say while they work, each with its own projects', () => {
    const { combined, heard } = apis()
    const told: string[] = []
    const stop = combined.onProgress((projectId, step) => told.push(`${projectId} ${step.target}`))

    heard.here[0]?.('p-1', { kind: 'reading', target: 'a.md' })
    heard.there[0]?.('aurora', { kind: 'reading', target: 'b.md' })
    stop()

    expect(told).toEqual(['p-1 a.md', 'server:aurora b.md'])
    expect(heard.here).toEqual([])
    expect(heard.there).toEqual([])
  })

  it('listens to the server alone for what this computer never tells', () => {
    const { here, there } = apis()
    let tell: (projectId: string, state: AskStanding) => void = () => {}
    const stopped = vi.fn()
    const combined = createCombinedApi(here, {
      ...there,
      onAskState: (listener) => {
        tell = listener
        return stopped
      },
    })
    const told: string[] = []

    const stop = combined.onAskState?.((projectId, state) =>
      told.push(`${projectId} ${state.status}`),
    )
    tell('aurora', { status: 'queued', askedAt: '2026-12-11T08:00:00Z' })
    stop?.()

    expect(told).toEqual(['server:aurora queued'])
    expect(stopped).toHaveBeenCalled()
  })
})

describe('the calls of the window to the server, through the main process', () => {
  const bridge = (overrides: Partial<ServerBridge> = {}): ServerBridge => ({
    origin: async () => ok('https://octo.example.test'),
    call: vi.fn(async () => ok({ status: 200, body: [{ id: 'aurora' }] })),
    stream: vi.fn(async (_path, onChunk) => {
      onChunk('event: done\n')
      onChunk('data: {"id":"q-1"}\n\n')
      return ok(null)
    }),
    ...overrides,
  })

  it('answers as the server did: its status and what it said', async () => {
    const through = bridge()
    const response = await createBridgedFetch(through)('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'Aurora' }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([{ id: 'aurora' }])
    expect(through.call).toHaveBeenCalledWith('POST', '/api/projects', { name: 'Aurora' })
  })

  it('says why a call that could not be made was not, as a failure of the way', async () => {
    const through = bridge({ call: async () => ({ ok: false, code: 'not_signed_in' }) })
    const response = await createBridgedFetch(through)('/api/projects')

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'not_signed_in' })
  })

  it('gives an answer that comes a little at a time as it comes', async () => {
    const response = await createBridgedFetch(bridge())('/api/projects/aurora/questions/q-1/events')

    expect(await response.text()).toBe('event: done\ndata: {"id":"q-1"}\n\n')
  })
})

describe('the sharing of a project of this computer', () => {
  const text = messages.sharing
  const notShared = { sharedId: null, proposed: [] }
  const proposed = [{ path: '_octo/posta/a.md', subject: 'Cena sabato', from: 'Marta' }]

  it('is not shown where a project cannot be shared', () => {
    const { container } = render(<SharingPanel api={{} as OctoApi} project={local} />)
    expect(container.textContent).toBe('')
  })

  it('shares a project under the codes the PM types, and says what was published', async () => {
    const api = {
      sharing: vi.fn(async () => ok(notShared)),
      shareProject: vi.fn(async () =>
        ok({
          sharedId: 'boreale-1',
          proposed,
          published: { added: 3, changed: 0, unchanged: 0, files: 3 },
        }),
      ),
    } as unknown as OctoApi
    render(<SharingPanel api={api} project={local} />)

    const share = await screen.findByRole('button', { name: text.share })
    expect((share as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(text.codes), {
      target: { value: 'PRJ000101, PRJ000102' },
    })
    fireEvent.click(share)

    expect(await screen.findByText(text.published(3))).toBeTruthy()
    expect(api.shareProject).toHaveBeenCalledWith('p-1', ['PRJ000101', 'PRJ000102'])
    expect(screen.getByText(text.proposed(1))).toBeTruthy()
  })

  it('says why a project could not be shared', async () => {
    const api = {
      sharing: vi.fn(async () => ok(notShared)),
      shareProject: vi.fn(async () => ({ ok: false, code: 'project_code_taken' })),
    } as unknown as OctoApi
    render(<SharingPanel api={api} project={local} />)

    fireEvent.change(await screen.findByLabelText(text.codes), { target: { value: 'PRJ000101' } })
    fireEvent.click(screen.getByRole('button', { name: text.share }))

    expect((await screen.findByRole('alert')).textContent).toContain('già di un progetto condiviso')
  })

  it('lists the mails that wait, and lets each go only when the PM says so', async () => {
    const api = {
      sharing: vi.fn(async () => ok({ sharedId: 'boreale-1', proposed })),
      shareMail: vi.fn(async () => ok({ sharedId: 'boreale-1', proposed: [] })),
    } as unknown as OctoApi
    render(<SharingPanel api={api} project={local} />)

    expect(await screen.findByText('Cena sabato')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text.shareMail }))

    await waitFor(() => expect(screen.queryByText('Cena sabato')).toBeNull())
    expect(api.shareMail).toHaveBeenCalledWith('p-1', '_octo/posta/a.md')
  })
})
