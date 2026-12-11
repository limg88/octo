// @vitest-environment jsdom
import type { LinkedChoiceAsk, LinkedSourcesView } from '@octo/application'
import type { Project } from '@octo/domain'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi } from '../src/api.ts'
import { LinkedSourcesSection } from '../src/LinkedSourcesSection.tsx'
import { messages } from '../src/messages.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const ok = <T,>(value: T) => ({ ok: true as const, value })
const text = messages.serverSources.linked
const aurora = { id: 'aurora', name: 'Aurora', folder: '', addedAt: '' } as Project
const W = '00000000-0000-7000-8000-00000000000a'
const ARCHIVE = '00000000-0000-7000-8000-00000000000b'
const SPACE = '00000000-0000-7000-8000-00000000000c'
const COLLECTION = '00000000-0000-7000-8000-00000000000d'

const view = (change: Partial<LinkedSourcesView> = {}, mine = true): LinkedSourcesView => ({
  services: [
    { service: 'brainy', available: true, mine, holders: mine ? ['Paola Verdi'] : [], last: null },
    { service: 'galley', available: false, mine: false, holders: [], last: null },
  ],
  brainy: null,
  galley: null,
  ...change,
})
const LISTS: Record<LinkedChoiceAsk['kind'], Array<{ id: string; name: string }>> = {
  workspaces: [{ id: W, name: 'Octo' }],
  archives: [{ id: ARCHIVE, name: 'Logbook 2026' }],
  spaces: [{ id: SPACE, name: 'Aurora' }],
  collections: [{ id: COLLECTION, name: 'Aurora · riunioni' }],
  projects: [{ id: 'Aurora', name: 'Aurora' }],
  galley: [],
}

function setup(first: LinkedSourcesView, overrides: Partial<OctoApi> = {}) {
  return {
    linkedSources: vi.fn(async () => ok(first)),
    linkedChoices: vi.fn(async (_id: string, ask: LinkedChoiceAsk) => ok(LISTS[ask.kind])),
    ...overrides,
  } as unknown as OctoApi
}
const choose = async (label: string, value: string) => {
  await waitFor(() =>
    expect(screen.getByLabelText(label).querySelector(`[value="${value}"]`)).toBeTruthy(),
  )
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('Brainy and Galley in the sources of a shared project', () => {
  it('opens the sign-in of the service in another tab, and says what cannot be linked', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    const linkService = vi.fn(async () => ok({ url: 'https://brainy.example/authorize' }))
    render(<LinkedSourcesSection api={setup(view({}, false), { linkService })} project={aurora} />)

    fireEvent.click(await screen.findByText(text.link))

    await waitFor(() => expect(screen.getByText(text.afterSignIn)).toBeTruthy())
    expect(linkService).toHaveBeenCalledWith('aurora', 'brainy')
    expect(opened).toHaveBeenCalledWith('https://brainy.example/authorize', '_blank', 'noopener')
    expect(screen.getByText(text.unavailable)).toBeTruthy()
    // Who did not sign in sets nothing up.
    expect(screen.queryByText(text.configure)).toBeNull()
  })

  it('sets the meetings of a project by choosing from lists, never typing an id', async () => {
    const saved = view({
      brainy: {
        workspaceId: W,
        spaceId: SPACE,
        collectionId: COLLECTION,
        archiveCollectionId: ARCHIVE,
        project: 'Aurora',
        since: null,
      },
    })
    const saveBrainySource = vi.fn(async () => ok(saved))
    render(<LinkedSourcesSection api={setup(view(), { saveBrainySource })} project={aurora} />)

    fireEvent.click(await screen.findByText(text.configure))
    await choose(text.workspace, W)
    await choose(text.archive, ARCHIVE)
    await choose(text.project, 'Aurora')
    await choose(text.space, SPACE)
    await choose(text.collection, COLLECTION)
    fireEvent.click(screen.getByText(text.save))

    await waitFor(() => expect(screen.getByText(text.brainyNow('Aurora', null))).toBeTruthy())
    expect(saveBrainySource).toHaveBeenCalledWith('aurora', saved.brainy)
  })

  it('says beside the command that Brainy made no space, and keeps what was written', async () => {
    const createClientSpace = vi.fn(async () => ({
      ok: false as const,
      code: 'space_refused' as const,
    }))
    render(<LinkedSourcesSection api={setup(view(), { createClientSpace })} project={aurora} />)

    fireEvent.click(await screen.findByText(text.configure))
    await choose(text.workspace, W)
    await choose(text.archive, ARCHIVE)
    await choose(text.project, 'Aurora')
    fireEvent.click(screen.getByLabelText(text.newSpace))
    fireEvent.change(screen.getByLabelText(text.spaceTitle), { target: { value: 'Aurora' } })
    fireEvent.change(screen.getByLabelText(text.group), { target: { value: 'Nessuno' } })
    fireEvent.click(screen.getByText(text.createSpace))

    const said = await screen.findByRole('alert')
    expect(said.textContent).toContain('gruppo')
    // Inside the form, where the person is looking: not above the list of the services.
    expect(said.closest('form')).not.toBeNull()
    expect((screen.getByLabelText(text.group) as HTMLInputElement).value).toBe('Nessuno')
  })

  it('names the collection of Galley it reads, and says how much a reading brought', async () => {
    const at = '2026-12-11T09:00:00Z'
    const by = { id: 'u-1', name: 'Paola Verdi' }
    const read = (feed: 'brainy' | 'galley', written: number, unchanged: number) => ({
      feed,
      at,
      outcome: 'read' as const,
      written,
      unchanged,
      by,
      error: null,
    })
    const before = view({ galley: { collectionId: COLLECTION, name: 'Aurora · documenti' } })
    const after: LinkedSourcesView = {
      ...before,
      services: [
        { service: 'brainy', available: true, mine: true, holders: [], last: read('brainy', 2, 1) },
        { service: 'galley', available: true, mine: true, holders: [], last: read('galley', 1, 0) },
      ],
    }
    const readLinkedSources = vi.fn(async () => ok(after))
    render(<LinkedSourcesSection api={setup(before, { readLinkedSources })} project={aurora} />)

    expect(await screen.findByText(text.galleyNow('Aurora · documenti'))).toBeTruthy()
    fireEvent.click(screen.getByText(text.readNow))

    const said = await screen.findByText(
      text.readDone([
        { service: 'brainy', written: 2, unchanged: 1 },
        { service: 'galley', written: 1, unchanged: 0 },
      ]),
    )
    expect(said.textContent).toContain('Riunioni: 2 nuove o cambiate, 1 invariata')
    expect(said.textContent).toContain('Documenti: 1 nuovo o cambiato, 0 invariati')
  })

  it('asks Octo for a new space only with a title and a group', async () => {
    const createClientSpace = vi.fn(async () => ok(view()))
    render(<LinkedSourcesSection api={setup(view(), { createClientSpace })} project={aurora} />)

    fireEvent.click(await screen.findByText(text.configure))
    await choose(text.workspace, W)
    await choose(text.archive, ARCHIVE)
    await choose(text.project, 'Aurora')
    fireEvent.click(screen.getByLabelText(text.newSpace))
    fireEvent.change(screen.getByLabelText(text.spaceTitle), { target: { value: 'Aurora' } })
    expect((screen.getByText(text.createSpace) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(text.group), { target: { value: 'Aurora' } })
    fireEvent.click(screen.getByText(text.createSpace))

    await waitFor(() =>
      expect(createClientSpace).toHaveBeenCalledWith('aurora', {
        workspaceId: W,
        project: 'Aurora',
        since: null,
        archiveCollectionId: ARCHIVE,
        title: 'Aurora',
        group: 'Aurora',
      }),
    )
  })

  it('says that a workspace has no space yet, and what the saving still waits for', async () => {
    const linkedChoices = vi.fn(async (_id: string, ask: LinkedChoiceAsk) =>
      ok(ask.kind === 'spaces' ? [] : LISTS[ask.kind]),
    )
    render(<LinkedSourcesSection api={setup(view(), { linkedChoices })} project={aurora} />)

    fireEvent.click(await screen.findByText(text.configure))
    expect(
      screen.getByText(text.missing([text.workspace, text.project, text.space, text.collection])),
    ).toBeTruthy()
    await choose(text.workspace, W)
    await choose(text.archive, ARCHIVE)
    await choose(text.project, 'Aurora')

    await waitFor(() => expect(screen.getByText(text.noSpaces)).toBeTruthy())
    expect(screen.getByText(text.missing([text.space, text.collection]))).toBeTruthy()
    expect((screen.getByText(text.save) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByLabelText(text.newSpace))
    expect(screen.queryByText(text.noSpaces)).toBeNull()
    expect(screen.getByText(text.missing([text.spaceTitle, text.group]))).toBeTruthy()
    fireEvent.change(screen.getByLabelText(text.spaceTitle), { target: { value: 'Aurora' } })
    fireEvent.change(screen.getByLabelText(text.group), { target: { value: 'Aurora' } })
    expect(screen.queryByText(/^Per salvare manca/)).toBeNull()
  })

  it('shows what a sorting would move before it moves anything', async () => {
    const configured = view({
      brainy: {
        workspaceId: W,
        spaceId: SPACE,
        collectionId: COLLECTION,
        archiveCollectionId: ARCHIVE,
        project: 'Aurora',
        since: null,
      },
    })
    const sortMeetings = vi.fn(async () =>
      ok({
        archiveSeen: true,
        moved: 0,
        rows: [{ id: 'm-1', title: 'Kickoff Aurora', day: '2026-11-10' }],
      }),
    )
    render(<LinkedSourcesSection api={setup(configured, { sortMeetings })} project={aurora} />)

    fireEvent.click(await screen.findByText(text.sortDry))

    expect(await screen.findByText('2026-11-10 · Kickoff Aurora')).toBeTruthy()
    expect(screen.getByText(text.sortFound(1))).toBeTruthy()
    expect(sortMeetings).toHaveBeenCalledWith('aurora', true)
  })

  it('says so when the server links nothing', async () => {
    const off = setup(view(), {
      linkedSources: async () => ({ ok: false, code: 'secret_store_unavailable' }),
    })
    render(<LinkedSourcesSection api={off} project={aurora} />)

    expect(await screen.findByText(text.off)).toBeTruthy()
    expect(screen.queryByText('Brainy')).toBeNull()
  })
})
