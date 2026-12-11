// @vitest-environment jsdom
import type { AgentStatus } from '@octo/application'
import type { QuestionRecord } from '@octo/domain'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/App.tsx'
import { linkMarkers, markerOfLink } from '../src/answer-text.ts'
import type { OctoApi, Result } from '../src/api.ts'
import { messages, progressText } from '../src/messages.ts'
import { SERVED_BY_SERVER } from '../src/sections.ts'
import { quotedBlock, readableHere, sourceBlocks } from '../src/source-text.ts'
import {
  answered,
  aurora,
  boreale,
  documentsRun,
  documentsView,
  emptyToday,
  fakeApi,
  ok,
} from './support/fake-api.ts'

/** Octo opens on the page of the day: the questions are a section away. */
async function openAsk() {
  fireEvent.click(await screen.findByRole('tab', { name: messages.ask }))
}

async function askQuestion(text: string) {
  await openAsk()
  fireEvent.change(await screen.findByPlaceholderText(messages.askPlaceholder), {
    target: { value: text },
  })
  fireEvent.click(screen.getByRole('button', { name: messages.askSubmit }))
}

afterEach(cleanup)

describe('App', () => {
  it('says beside «Oggi» how many things wait, and counts again after a reading elsewhere', async () => {
    let changed: (projectId: string) => void = () => {}
    let count = 3
    const { api } = fakeApi({
      todayView: vi.fn(async () => ok({ ...emptyToday, count })),
      onSourcesChanged: (listener) => {
        changed = listener
        return () => {}
      },
    })
    render(<App api={api} />)
    // The page of the day is open: it says itself how much it asks.
    const today = await screen.findByRole('tab', { name: /^Oggi/ })
    await waitFor(() => expect(today.textContent).toBe('Oggi3'))
    // In another section the count is asked after every reading of this project.
    await openAsk()
    count = 0
    await act(async () => changed('altro'))
    expect(today.textContent).toBe('Oggi3')
    await act(async () => changed('p-1'))
    // Nothing is said of zero.
    await waitFor(() => expect(today.textContent).toBe('Oggi'))
  })

  it('tells with a notice of the system a signal that comes first, unless the PM is looking', async () => {
    let entered: Parameters<Parameters<OctoApi['onTodayEntered']>[0]>[0] | null = null
    let tell: Parameters<OctoApi['onTodayEntered']>[0] = () => {}
    const notices: Array<{ title: string; body: string; click: () => void }> = []
    const { api } = fakeApi({
      listProjects: async () => ok([aurora, boreale]),
      onTodayEntered: (listener) => {
        tell = listener
        return () => {}
      },
    })
    render(<App api={api} notify={(title, body, click) => notices.push({ title, body, click })} />)
    await screen.findByRole('tab', { name: /^Oggi/ })
    const item = {
      key: 'bugs-stuck',
      band: 'due' as const,
      facts: { kind: 'bugs_stuck' as const, count: 6, stuckDays: 30, oldestDays: 90 },
      weight: 6,
      target: 'dashboard' as const,
      asOf: null,
    }
    entered = { projectId: boreale.id, projectName: boreale.name, item }
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    // Another project than the one in view: the PM is told.
    await act(async () => tell(entered as NonNullable<typeof entered>))
    expect(notices.map(({ title, body }) => [title, body])).toEqual([
      ['6 bug fermi da più di 30 giorni', messages.today.notifyBody(boreale.name)],
    ])
    // The page of that very project is in front: nothing is told.
    await act(async () =>
      tell({ ...entered, projectId: aurora.id, projectName: aurora.name } as never),
    )
    expect(notices).toHaveLength(1)
    // A meeting about to start is told with how long is left and how much there is to bring.
    for (const toBring of [0, 1, 3]) {
      await act(async () => tell({ ...entered, meeting: { minutes: 15, toBring } } as never))
    }
    expect(notices.slice(1).map(({ body }) => body)).toEqual([
      `${boreale.name} · fra 15 minuti`,
      `${boreale.name} · fra 15 minuti · 1 cosa da portare`,
      `${boreale.name} · fra 15 minuti · 3 cose da portare`,
    ])
    // A click on the notice brings Octo in front, on the page of the day of that project.
    await openAsk()
    await act(async () => notices[0]?.click())
    expect(api.focusWindow).toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /^Oggi/ }).getAttribute('aria-selected')).toBe('true'),
    )
    expect(screen.getByRole('heading', { name: boreale.name })).toBeTruthy()
    focus.mockRestore()
  })

  it('shows the answer with each source checked and what is left to check', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)

    await askQuestion('Quando consegniamo?')

    expect(await screen.findByText(messages.toCheck(2))).toBeTruthy()
    expect(api.ask).toHaveBeenCalledWith('p-1', 'Quando consegniamo?', null, false)
    // The first source is in view beside the answer, with what the check found about it.
    const panel = screen.getByRole('complementary', { name: messages.citation.panel })
    expect(within(panel).getByText('Frase riscontrata nel file')).toBeTruthy()
    expect(within(panel).getByText(messages.citation.foundNote)).toBeTruthy()
    // A marker shows its source there, and the answer stays where it is.
    fireEvent.click(screen.getByRole('button', { name: messages.citation.marker(2) }))
    expect(within(panel).getByText('La frase non è nel file')).toBeTruthy()
    expect(within(panel).getByText(messages.citation.notFoundNote)).toBeTruthy()
    expect(screen.getByText(messages.toCheck(2))).toBeTruthy()
    expect(screen.getByText(messages.citation.orphan(3))).toBeTruthy()
    expect(screen.getByText('data di collaudo')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'sito' })).toBeNull()

    // Every source stays one click away, by a name a person reads; the original opens from there.
    fireEvent.click(screen.getByRole('button', { name: 'wiki · stato' }))
    expect(within(panel).getByText('wiki/stato.md')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: messages.citation.open }))
    // A text is read inside Octo, on the sentence quoted; the original is one click further.
    const reader = await screen.findByRole('dialog', { name: 'wiki/stato.md' })
    expect(api.readEvidence).toHaveBeenCalledWith('p-1', 'wiki/stato.md')
    expect(api.openEvidence).not.toHaveBeenCalled()
    const quoted = await waitFor(() => {
      const found = reader.querySelector('.source-quoted')
      expect(found).not.toBeNull()
      return found as Element
    })
    expect(quoted.textContent).toContain('fissata al 12 dicembre 2026')
    expect(within(reader).getByRole('heading', { name: 'Stato' })).toBeTruthy()
    fireEvent.click(within(reader).getByRole('button', { name: messages.reader.openWithSystem }))
    expect(api.openEvidence).toHaveBeenCalledWith('p-1', 'wiki/stato.md')
    fireEvent.click(within(reader).getByRole('button', { name: messages.close }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tells what the agent is doing and lets the PM stop it', async () => {
    let finish: (result: Result<QuestionRecord>) => void = () => {}
    const { api, emit } = fakeApi({
      ask: () => new Promise<Result<QuestionRecord>>((resolve) => (finish = resolve)),
    })
    render(<App api={api} />)

    await askQuestion('Quando consegniamo?')
    expect(await screen.findByText(messages.working)).toBeTruthy()

    act(() => emit('p-2', { kind: 'reading', target: 'altro.md' }))
    act(() => emit('p-1', { kind: 'reading', target: 'wiki/stato.md' }))
    expect(screen.getByRole('status').textContent).toBe('Leggo wiki/stato.md')

    fireEvent.click(screen.getByRole('button', { name: messages.askCancel }))
    expect(api.cancelAsk).toHaveBeenCalledWith('p-1')

    await act(async () => finish({ ok: false, code: 'agent_cancelled' }))
    expect(await screen.findByText('Domanda fermata.')).toBeTruthy()
  })

  it('keeps the history and explains a question that failed', async () => {
    const failed: QuestionRecord = {
      ...answered,
      id: 'q-0',
      answer: null,
      error: 'agent_not_signed_in',
    }
    const verified: QuestionRecord = {
      ...answered,
      answer: {
        text: 'Consegna il 12 dicembre [1].',
        citations: [
          {
            n: 1,
            path: 'wiki/stato.md',
            quote: 'fissata al 12 dicembre 2026',
            status: 'verified',
            modifiedAt: null,
          },
        ],
        missing: [],
        markersWithoutCitation: [],
      },
    }
    const { api } = fakeApi({ listQuestions: async () => ok([failed, verified]) })
    render(<App api={api} />)
    await openAsk()
    // What was asked before there were conversations is kept together, one click away.
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(messages.askChats.legacy) }),
    )

    expect(await screen.findByText(messages.allVerified(1))).toBeTruthy()
    expect(screen.getByText(/Claude non ha un accesso attivo/)).toBeTruthy()
  })

  const openMenu = async () =>
    fireEvent.click(await screen.findByRole('button', { name: /Aurora|Boreale|Nessun progetto/ }))
  const openAdd = async () => {
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: messages.addProject }))
    return screen.getByRole('dialog', { name: messages.addDialog.title })
  }
  const openManage = async () => {
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: messages.manage.open }))
    return screen.getByRole('dialog', { name: messages.manage.title })
  }

  it('works on an api it cannot change, as the bridge of the desktop app gives it', async () => {
    const { api } = fakeApi()
    render(<App api={Object.freeze(api)} />)

    expect(await screen.findByRole('heading', { name: 'Aurora' })).toBeTruthy()
  })

  it('offers only what the server serves: its projects and its sections, nothing of the computer', async () => {
    const asked: string[] = []
    const { api } = fakeApi({
      listProjects: async () => ok([{ ...aurora, folder: '' }]),
      agentStatus: async () => {
        asked.push('agentStatus')
        return ok({ available: false as const, reason: 'not_installed' as const })
      },
      checkForUpdate: async () => {
        asked.push('checkForUpdate')
        return ok(null)
      },
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)

    expect(await screen.findByRole('heading', { name: 'Aurora' })).toBeTruthy()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      messages.todayTab,
      messages.ask,
      messages.deliverablesTab,
      messages.dashboardTab,
      messages.sheetTab,
      messages.sourcesTab,
    ])
    expect(screen.queryByText(messages.shell.folder)).toBeNull()
    // The model is the server's: what is said of it is not of a computer.
    expect(await screen.findByText(messages.serverModelMissingTitle)).toBeTruthy()
    expect(screen.queryByText(messages.agentMissingTitle)).toBeNull()
    await openMenu()
    const menu = screen.getByRole('menu', { name: messages.projects })
    expect(within(menu).queryByRole('menuitem')).toBeNull()
    expect(asked).toEqual(['agentStatus'])
  })

  it('offers to calculate on a project of the server when the server calculates', async () => {
    const shared = { ...aurora, folder: '', shared: true, role: 'owner' as const }
    const { api } = fakeApi({
      listProjects: async () => ok([shared]),
      agentStatus: async () =>
        ok<AgentStatus>({ available: true, version: 'modello-standard', computes: true }),
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)
    await openAsk()

    expect(await screen.findByLabelText(messages.computed.option)).toBeTruthy()
    expect(screen.getByText(messages.serverModelReady('modello-standard'))).toBeTruthy()
  })

  it('says to who has no role why no shared project is there, without a way to add one', async () => {
    const { api } = fakeApi({ listProjects: async () => ok([]) })
    render(<App api={api} served={SERVED_BY_SERVER} />)

    expect(await screen.findByText(messages.noSharedProjectBody)).toBeTruthy()
    expect(screen.queryByRole('button', { name: messages.addProject })).toBeNull()
  })

  it('offers all the projects of the server on one page, as the server gives them', async () => {
    const shared = { ...aurora, folder: '', shared: true, role: 'owner' as const }
    const row = {
      project: shared,
      counts: { alert: 0, due: 2, waiting: 0, numbers: 0, watch: 1 },
      first: [],
      evaluatedAt: null,
      failed: false,
    }
    const other = { ...shared, id: 'boreale', name: 'Boreale' }
    const { api } = fakeApi({
      listProjects: async () => ok([shared, other]),
      todayOverview: vi.fn(async () => ok([row])),
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)
    await openMenu()
    // The menu can be opened before the projects have arrived: the entry is there once two have.
    fireEvent.click(await screen.findByRole('menuitem', { name: messages.overview.open }))

    expect(await screen.findByRole('heading', { name: messages.overview.title })).toBeTruthy()
    expect(await screen.findByText(messages.overview.counts(2, 1))).toBeTruthy()
  })

  it('opens a project its owner brings back when no other project was open', async () => {
    const shared = { ...aurora, folder: '', shared: true, role: 'owner' as const }
    const { api } = fakeApi({
      listProjects: async () => ok([]),
      createSharedProject: vi.fn(),
      archivedProjects: vi.fn(async () => ok([shared])),
      restoreProject: vi.fn(async () => ok(shared)),
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: messages.manage.open }))
    fireEvent.click(
      await screen.findByRole('button', { name: messages.manageShared.restoreOf('Aurora') }),
    )
    const dialog = screen.getByRole('dialog', { name: messages.manageShared.title })
    fireEvent.click(
      within(dialog).getAllByRole('button', { name: messages.close })[0] as HTMLElement,
    )

    await waitFor(() => expect(screen.queryByText(messages.noSharedProjectBody)).toBeNull())
    expect(screen.getByRole('button', { name: /Aurora/ })).toBeTruthy()
  })

  it('leads a delegate too from a deliverable for the client to «Evidenze»', async () => {
    const shared = { ...aurora, folder: '', shared: true, role: 'delegate' as const }
    const kind = {
      id: 'nota',
      title: 'Nota al cliente',
      summary: 'Una nota.',
      audience: 'client' as const,
      fields: [],
      instructions: '',
      checklist: [],
    }
    const { api } = fakeApi({
      listProjects: async () => ok([shared]),
      deliverableCatalog: vi.fn(async () => ok([kind])),
      evidenceClasses: vi.fn(async () => ok([])),
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.deliverablesTab }))
    fireEvent.click(await screen.findByRole('button', { name: /Nota al cliente/ }))
    fireEvent.click(await screen.findByRole('button', { name: messages.clientEvidence.open }))
    expect(await screen.findByRole('heading', { name: messages.serverEvidence.title })).toBeTruthy()
  })

  it('leads who manages the model and has no project to the model of the server, and nobody else', async () => {
    const engine = { settings: null, editable: true, models: ['claude/sonnet'], reachable: true }
    const { api } = fakeApi({
      listProjects: async () => ok([]),
      engineSettings: vi.fn(async () => ok(engine)),
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)
    fireEvent.click(await screen.findByRole('button', { name: messages.noProjectEngine }))
    expect(await screen.findByRole('heading', { name: messages.serverEngine.title })).toBeTruthy()
    expect(screen.queryByText(messages.noSharedProjectBody)).toBeNull()
    cleanup()

    const other = fakeApi({
      listProjects: async () => ok([]),
      engineSettings: vi.fn(async () => ok({ ...engine, editable: false })),
    })
    render(<App api={other.api} served={SERVED_BY_SERVER} />)
    expect(await screen.findByText(messages.noSharedProjectBody)).toBeTruthy()
    await waitFor(() => expect(other.api.engineSettings).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: messages.noProjectEngine })).toBeNull()
  })

  it('offers a project of the server, beside those of the computer, only what the server serves', async () => {
    const shared = { ...boreale, id: 'server:boreale', folder: '', shared: true }
    const { api } = fakeApi({ listProjects: async () => ok([aurora, shared]) })
    render(<App api={api} />)
    const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent)
    expect(await screen.findByRole('heading', { name: 'Aurora' })).toBeTruthy()
    const all = tabs().length
    fireEvent.click(screen.getByRole('tab', { name: messages.dashboardTab }))

    await openMenu()
    const menu = screen.getByRole('menu', { name: messages.projects })
    const item = within(menu).getByRole('menuitemradio', { name: /Boreale/ })
    expect(item.textContent).toContain(messages.sharedProject)
    // The mark and the name with what is said of it: two cells, so the row stays one line.
    expect(item.children).toHaveLength(2)
    expect(item.childNodes).toHaveLength(2)
    fireEvent.click(item)

    // The section in view is not one the server serves: the project opens on the page of the day.
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    await waitFor(() =>
      expect(tabs()).toEqual([
        messages.todayTab,
        messages.ask,
        messages.deliverablesTab,
        messages.dashboardTab,
        messages.sheetTab,
        messages.sourcesTab,
      ]),
    )
    expect(screen.queryByText(messages.shell.folder)).toBeNull()
    expect(api.todayView).toHaveBeenCalledWith('server:boreale')

    fireEvent.keyDown(window, { key: '1', metaKey: true })
    expect(await screen.findByRole('heading', { name: 'Aurora' })).toBeTruthy()
    expect(tabs()).toHaveLength(all)
  })

  it('lays the settings of a shared project in parts, each in a column of its own', async () => {
    const shared = { ...boreale, id: 'server:boreale', folder: '', shared: true }
    const { api } = fakeApi({ listProjects: async () => ok([shared]) })
    render(<App api={api} served={SERVED_BY_SERVER} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))
    fireEvent.click(await screen.findByRole('tab', { name: messages.serverSettingsParts.tickets }))

    const tickets = await screen.findByRole('region', { name: messages.serverTickets.title })
    expect(tickets.closest('.server-settings')).not.toBeNull()
  })

  it('shows who is responsible for a unit the figures of a shared project, and nothing else', async () => {
    const shared = { ...aurora, folder: '', shared: true, role: 'bu_manager' as const }
    const projectIndicators = vi.fn(async () =>
      ok({
        period: '2026-11',
        publishedAt: '2026-11-21T10:00:00.000Z',
        codes: [],
        total: {
          ordered: null,
          invoiced: null,
          recognized: null,
          toInvoice: null,
          recognizedShare: null,
        },
      }),
    )
    const { api } = fakeApi({ listProjects: async () => ok([shared]), projectIndicators })
    render(<App api={api} served={SERVED_BY_SERVER} />)

    expect(await screen.findByText(messages.serverSheet.asOf('2026-11'))).toBeTruthy()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([messages.sheetTab])
    expect(projectIndicators).toHaveBeenCalledWith('p-1')
  })

  it('switches project from the list in the sidebar, by click or by number', async () => {
    const { api } = fakeApi({ listProjects: async () => ok([aurora, boreale]) })
    render(<App api={api} />)
    await openMenu()
    const menu = screen.getByRole('menu', { name: messages.projects })
    expect(
      within(menu).getByRole('menuitemradio', { name: 'Aurora' }).getAttribute('aria-checked'),
    ).toBe('true')

    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Boreale' }))
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    expect(screen.queryByRole('menu')).toBeNull()

    fireEvent.keyDown(window, { key: '1', metaKey: true })
    expect(await screen.findByRole('heading', { name: 'Aurora' })).toBeTruthy()
    fireEvent.keyDown(window, { key: '2', ctrlKey: true })
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    // A number with no project, or without the modifier, changes nothing.
    fireEvent.keyDown(window, { key: '7', metaKey: true })
    fireEvent.keyDown(window, { key: '1' })
    expect(screen.getByRole('heading', { name: 'Boreale' })).toBeTruthy()

    await openMenu()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('adds a project from a folder and opens its sources', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)
    const dialog = await openAdd()
    fireEvent.click(within(dialog).getByRole('button', { name: messages.addDialog.existingChoose }))
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByRole('region', { name: messages.guideTitle })).toBeTruthy()
  })

  it('points a project at the folder it was moved to, keeping it the same project', async () => {
    const moved = { ...boreale, folder: '/OneDrive/Boreale' }
    const { api } = fakeApi({
      listProjects: async () => ok([aurora, boreale]),
      relocateProject: vi
        .fn<OctoApi['relocateProject']>()
        .mockResolvedValueOnce(ok(null))
        .mockResolvedValueOnce({ ok: false, code: 'project_already_added' })
        .mockResolvedValue(ok(moved)),
    })
    render(<App api={api} />)
    const dialog = await openManage()
    const relocate = () =>
      fireEvent.click(
        within(dialog).getByRole('button', { name: messages.manage.relocateOf('Boreale') }),
      )

    // The PM closes the dialog of the system: nothing changes.
    relocate()
    await waitFor(() => expect(api.relocateProject).toHaveBeenCalledWith(boreale.id))
    expect(within(dialog).getByText(boreale.folder)).toBeTruthy()

    relocate()
    expect(await screen.findByRole('alert')).toBeTruthy()

    relocate()
    expect(await within(dialog).findByText('/OneDrive/Boreale')).toBeTruthy()
  })

  it('takes a project off only after a confirmation, and puts it back', async () => {
    const { api } = fakeApi({
      listProjects: async () => ok([aurora, boreale]),
      removeProject: vi
        .fn<OctoApi['removeProject']>()
        .mockResolvedValueOnce({ ok: false, code: 'project_not_found' })
        .mockResolvedValue(ok(null)),
    })
    render(<App api={api} />)
    const dialog = await openManage()
    fireEvent.click(
      within(dialog).getByRole('button', { name: messages.manage.removeOf('Boreale') }),
    )
    const confirm = screen.getByRole('dialog', { name: messages.manage.confirmTitle('Boreale') })
    expect(confirm.textContent).toContain(messages.manage.confirmBody)
    expect(api.removeProject).not.toHaveBeenCalled()

    // Changing one's mind goes back to the list, with the project still there.
    fireEvent.click(within(confirm).getByRole('button', { name: messages.cancel }))
    expect(api.removeProject).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: messages.manage.removeOf('Boreale') }))
    fireEvent.click(screen.getByRole('button', { name: messages.manage.confirm }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/non è più in elenco/)
    fireEvent.click(screen.getByRole('button', { name: messages.manage.confirm }))

    const note = await screen.findByRole('status')
    expect(note.textContent).toBe(messages.manage.removed('Boreale'))
    expect(api.removeProject).toHaveBeenLastCalledWith('p-2')
    expect(screen.queryByRole('dialog')).toBeNull()
    // The project that was open stays open.
    expect(screen.getByRole('heading', { name: 'Aurora' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: messages.manage.undo }))
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    expect(api.restoreProject).toHaveBeenCalledWith('p-2')
    expect(screen.queryByText(messages.manage.removed('Boreale'))).toBeNull()
  })

  it('opens another project when the open one is taken off, and says when undo fails', async () => {
    const { api } = fakeApi({
      restoreProject: async () => ({ ok: false, code: 'project_not_found' }),
    })
    render(<App api={api} />)
    const dialog = await openManage()
    fireEvent.click(
      within(dialog).getByRole('button', { name: messages.manage.removeOf('Aurora') }),
    )
    fireEvent.click(screen.getByRole('button', { name: messages.manage.confirm }))
    expect(await screen.findByText(messages.noProjectTitle, { selector: 'h2' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: messages.manage.undo }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/non è più in elenco/)
    // Every notice closes.
    for (const close of screen.getAllByRole('button', { name: messages.close })) {
      fireEvent.click(close)
    }
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()

    const empty = await openManage()
    expect(empty.textContent).toContain(messages.manage.none)
    fireEvent.click(
      within(empty).getAllByRole('button', { name: messages.close })[0] as HTMLElement,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('makes a new project from its name and opens its sources', async () => {
    const { api } = fakeApi({
      createProject: vi
        .fn<OctoApi['createProject']>()
        .mockResolvedValueOnce({ ok: false, code: 'project_folder_exists' })
        .mockResolvedValueOnce(ok(null))
        .mockResolvedValue(ok(boreale)),
    })
    render(<App api={api} />)
    const dialog = await openAdd()
    const create = within(dialog).getByRole<HTMLButtonElement>('button', {
      name: messages.newProjectCreate,
    })
    expect(create.disabled).toBe(true)
    fireEvent.change(within(dialog).getByLabelText(messages.newProjectName), {
      target: { value: 'Boreale' },
    })
    fireEvent.click(create)
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/c’è già una cartella/)
    // The PM closes the system dialog: the name stays, to try again.
    fireEvent.click(create)
    await waitFor(() => expect(api.createProject).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText<HTMLInputElement>(messages.newProjectName).value).toBe('Boreale')
    fireEvent.click(create)
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    expect(api.createProject).toHaveBeenLastCalledWith('Boreale')
    expect(await screen.findByRole('region', { name: messages.guideTitle })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes a dialog with Cancel, with Escape or outside it, and forgets its error', async () => {
    const { api } = fakeApi({
      addProject: async () => ({ ok: false, code: 'project_already_added' }),
    })
    render(<App api={api} />)
    let dialog = await openAdd()
    fireEvent.click(within(dialog).getByRole('button', { name: messages.addDialog.existingChoose }))
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/già fra i tuoi/)
    fireEvent.click(within(dialog).getByRole('button', { name: messages.cancel }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    dialog = await openAdd()
    fireEvent.keyDown(dialog, { key: 'Enter' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    dialog = await openAdd()
    fireEvent.mouseDown(dialog)
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.mouseDown(dialog.parentElement as HTMLElement)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the focus inside a dialog and gives it back when the dialog closes', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)
    const opener = await screen.findByRole('button', { name: 'Aurora' })
    opener.focus()
    const dialog = await openAdd()
    expect(document.activeElement).toBe(dialog)
    const stops = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
    const first = stops[0] as HTMLElement
    const last = stops.at(-1) as HTMLElement
    // From the dialog itself, back goes to its last stop; from the last, forward to the first.
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    // In the middle Tab is left to do what it does.
    ;(stops[1] as HTMLElement).focus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(document.activeElement).toBe(stops[1])
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('writes a backup and says the credentials are not in it', async () => {
    const { api } = fakeApi({
      saveBackup: vi
        .fn<OctoApi['saveBackup']>()
        .mockResolvedValueOnce({ ok: false, code: 'backup_not_written' })
        .mockResolvedValueOnce(ok(null))
        .mockResolvedValue(ok({ file: '/chiavetta/c.json', projects: 2 })),
    })
    render(<App api={api} />)
    const dialog = await openManage()
    const save = within(dialog).getByRole('button', { name: messages.backup.save })
    fireEvent.click(save)
    expect((await screen.findByRole('alert')).textContent).toMatch(/Non riesco a scrivere/)
    fireEvent.click(save)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(save)
    const note = await screen.findByRole('status')
    expect(note.textContent).toContain('/chiavetta/c.json: 2 progetti')
    expect(note.textContent).toMatch(/credenziali non ci sono/)
    // The note goes away when the PM has read it.
    fireEvent.click(screen.getByRole('button', { name: messages.close }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('restores a backup, lists the projects again and tells what was left out', async () => {
    const { api } = fakeApi()
    vi.mocked(api.listProjects)
      .mockResolvedValueOnce(ok([aurora]))
      .mockResolvedValue(ok([aurora, boreale]))
    render(<App api={api} />)
    const dialog = await openManage()
    fireEvent.click(within(dialog).getByRole('button', { name: messages.backup.restore }))
    const note = await screen.findByRole('status')
    expect(note.textContent).toContain('Ripristinati: Boreale.')
    expect(note.textContent).toContain('Già in elenco, lasciati come sono: Aurora.')
    expect(note.textContent).toMatch(/cartella non è su questo computer: Cometa/)
    expect(note.textContent).toContain(messages.backup.credentials)
    await openMenu()
    expect(screen.getByRole('menuitemradio', { name: 'Boreale' })).toBeTruthy()
    // The project that was open stays open.
    expect(screen.getByRole('heading', { name: 'Aurora' })).toBeTruthy()
  })

  it('says so when a backup holds no project, or is not a backup', async () => {
    const { api } = fakeApi({
      restoreBackup: vi
        .fn<OctoApi['restoreBackup']>()
        .mockResolvedValueOnce({ ok: false, code: 'backup_invalid' })
        .mockResolvedValueOnce(ok(null))
        .mockResolvedValue(ok({ restored: [], alreadyHere: [], skipped: [] })),
    })
    render(<App api={api} />)
    const dialog = await openManage()
    const restore = within(dialog).getByRole('button', { name: messages.backup.restore })
    fireEvent.click(restore)
    expect((await screen.findByRole('alert')).textContent).toMatch(/non è una copia di sicurezza/)
    fireEvent.click(restore)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    fireEvent.click(restore)
    expect((await screen.findByRole('status')).textContent).toBe(messages.backup.nothing)
  })

  it('offers ready questions that fill the composer without asking', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)
    await openAsk()
    const ready = await screen.findByRole('group', { name: messages.askReadyTitle })
    fireEvent.click(within(ready).getByRole('button', { name: 'Blocchi e rischi' }))
    const composer = screen.getByLabelText<HTMLTextAreaElement>(messages.askPlaceholder)
    expect(composer.value).toMatch(/^Quali sono oggi i blocchi e i rischi aperti/)
    expect(api.ask).not.toHaveBeenCalled()
  })

  it('guides a PM with no project and no agent, and explains errors', async () => {
    const { api } = fakeApi({
      agentStatus: async () => ok<AgentStatus>({ available: false, reason: 'not_installed' }),
      listProjects: async () => ok([]),
      addProject: vi
        .fn<OctoApi['addProject']>()
        .mockResolvedValueOnce(ok(null))
        .mockResolvedValueOnce({ ok: false, code: 'project_already_added' }),
    })
    render(<App api={api} />)

    expect(await screen.findByText(messages.noProjectTitle, { selector: 'h2' })).toBeTruthy()
    expect(await screen.findByText(messages.agentMissingTitle)).toBeTruthy()

    // With no project the page itself offers the way in.
    fireEvent.click(screen.getByRole('button', { name: messages.addProject }))
    const choose = screen.getByRole('button', { name: messages.addDialog.existingChoose })
    fireEvent.click(choose)
    await waitFor(() => expect(api.addProject).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(choose)
    expect(await screen.findByText('Questa cartella è già fra i tuoi progetti.')).toBeTruthy()
  })

  it('reports a project list or a history it cannot load', async () => {
    const first = fakeApi({ listProjects: async () => ({ ok: false, code: 'unexpected' }) })
    render(<App api={first.api} />)
    expect(await screen.findByText('Qualcosa non ha funzionato. Riprova.')).toBeTruthy()
    cleanup()

    const second = fakeApi({
      listQuestions: async () => ({ ok: false, code: 'project_not_found' }),
    })
    render(<App api={second.api} />)
    await openAsk()
    expect(await screen.findByText('Questo progetto non è più in elenco.')).toBeTruthy()
  })
})

describe('answer text', () => {
  it('links markers to their source and leaves real links alone', () => {
    expect(linkMarkers('a [1], b [2](x)')).toBe('a [1](#fonte-1), b [2](x)')
    expect(markerOfLink('#fonte-4')).toBe(4)
    expect(markerOfLink('https://example.com')).toBeNull()
    expect(markerOfLink(undefined)).toBeNull()
    expect(markerOfLink('#fonte-x')).toBeNull()
  })

  it('describes a step with or without a target', () => {
    expect(progressText({ kind: 'writing', target: '' })).toBe('Scrivo la risposta')
    expect(progressText({ kind: 'searching', target: 'budget' })).toBe('Cerco budget')
  })
})

describe('project tabs', () => {
  it('keeps a question to Claude running while the PM is in another section, and says where', async () => {
    let finish: (result: Result<QuestionRecord>) => void = () => {}
    const { api } = fakeApi({
      listProjects: vi.fn(async () => ok([aurora, boreale])),
      ask: () => new Promise<Result<QuestionRecord>>((resolve) => (finish = resolve)),
    })
    render(<App api={api} />)

    await askQuestion('Quando consegniamo?')
    expect(await screen.findByText(messages.working)).toBeTruthy()
    // Elsewhere in the project: the list says where Claude is working.
    fireEvent.click(screen.getByRole('tab', { name: messages.sourcesTab }))
    expect(await screen.findByText(messages.mailNotConfigured)).toBeTruthy()
    const askTab = screen.getByRole('tab', { name: new RegExp(`^${messages.ask}`) })
    expect(within(askTab).getByRole('img', { name: messages.nav.working })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: messages.todayTab }))

    // The answer comes while the PM is away: it is there at the return, and the mark is gone.
    await act(async () => finish(ok(answered)))
    expect(within(askTab).queryByRole('img', { name: messages.nav.working })).toBeNull()
    fireEvent.click(askTab)
    expect(await screen.findByText('12 dicembre')).toBeTruthy()

    // Another project starts from nothing: nothing of the first one stays behind.
    fireEvent.keyDown(window, { key: '2', metaKey: true })
    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('12 dicembre')).toBeNull())
  })

  it('cuts a text where a reader would, and finds the sentence under the marks of markdown', () => {
    const blocks = sourceBlocks(
      '---\na: 1\n---\n# T\r\n\r\nUno **due** tre quattro.\n\n```\nx\n\ny\n```\n\n~~~\naperto',
    )
    expect(blocks.map((block) => block.kind)).toEqual(['header', 'text', 'text', 'text', 'text'])
    expect(blocks[3]?.text).toBe('```\nx\n\ny\n```')
    expect(quotedBlock(blocks, 'uno due  TRE')).toBe(2)
    expect(quotedBlock(blocks, 'non c’è')).toBe(-1)
    expect(quotedBlock(blocks, ' ')).toBe(-1)
    // A sentence that goes on in the next block is found where it starts.
    const long = sourceBlocks(`${'parola '.repeat(8)}fine.\n\nSeguito del discorso.`)
    expect(quotedBlock(long, `${'parola '.repeat(8)}fine. Seguito del discorso.`)).toBe(0)
    expect(sourceBlocks('Solo testo')).toEqual([{ text: 'Solo testo', kind: 'text' }])
    expect(readableHere('wiki/stato.MD')).toBe(true)
    expect(readableHere('Contratti/ordine.pdf')).toBe(false)
  })

  it('switches between asking and the sources of the project', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)

    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))
    expect(await screen.findByText(messages.mailNotConfigured)).toBeTruthy()
    // The page loads once: with the real clock it must not reload at every render.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(api.mailSource).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('tab', { name: messages.ask }))
    expect(await screen.findByPlaceholderText(messages.askPlaceholder)).toBeTruthy()
  })

  it('groups the sections in the sidebar and moves among them with the arrows', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)
    await screen.findByRole('heading', { name: 'Aurora' })
    const group = (title: string) =>
      within(screen.getByRole('tablist', { name: title }))
        .getAllByRole('tab')
        .map((tab) => tab.textContent)
    expect(group(messages.nav.daily)).toEqual([messages.todayTab])
    expect(group(messages.nav.work)).toEqual([
      messages.ask,
      messages.deliverablesTab,
      messages.dashboardTab,
    ])
    expect(group(messages.nav.monthly)).toEqual([
      // The hours and the forecast of the month are parts of «Commessa», not sections.
      messages.sheetTab,
    ])
    // The progress form and the alignment of the sprint are deliverables of the project now.
    for (const gone of ['Avanzamento', 'Allineamento']) {
      expect(screen.queryByRole('tab', { name: gone })).toBeNull()
    }
    expect(group(messages.nav.project)).toEqual([messages.sourcesTab])

    // The settings have tabs of their own: the section in use is the one of the sidebar.
    const selected = () =>
      within(screen.getByRole('navigation', { name: messages.projects })).getByRole('tab', {
        selected: true,
      }).textContent
    const today = screen.getByRole('tab', { name: messages.todayTab })
    // Octo opens on the page of the day.
    expect(selected()).toBe(messages.todayTab)
    // Down goes to the next section whatever its group; up from the first goes to the last.
    fireEvent.keyDown(today, { key: 'ArrowDown' })
    expect(selected()).toBe(messages.ask)
    expect(document.activeElement?.textContent).toBe(messages.ask)
    fireEvent.keyDown(today, { key: 'ArrowUp' })
    expect(selected()).toBe(messages.sourcesTab)
    fireEvent.keyDown(today, { key: 'a' })
    expect(selected()).toBe(messages.sourcesTab)
    // On a narrow screen the sections are in a row: right and left move through it as well.
    fireEvent.keyDown(today, { key: 'ArrowRight' })
    expect(selected()).toBe(messages.ask)
    fireEvent.keyDown(today, { key: 'ArrowLeft' })
    expect(selected()).toBe(messages.sourcesTab)
    // Inside «Commessa» the hours are a place of their own, and the sidebar stays on the section.
    fireEvent.click(screen.getByRole('tab', { name: messages.sheetTab }))
    fireEvent.click(await screen.findByRole('tab', { name: messages.sheet.parts.hours }))
    expect(selected()).toBe(messages.sheetTab)
    expect(
      screen.getByRole('tab', { name: messages.sheet.parts.hours }).getAttribute('aria-selected'),
    ).toBe('true')
  })

  it('has no sections to show while there is no project', async () => {
    const { api } = fakeApi({ listProjects: async () => ok([]) })
    render(<App api={api} />)
    await screen.findByText(messages.noProjectTitle, { selector: 'h2' })
    expect(screen.queryByRole('tab')).toBeNull()
  })

  it('lists the sources as rows that open one at a time, apart from people and the rest', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))
    await screen.findByText(messages.mailNotConfigured)
    const formOf = (label: string) => screen.getByLabelText(label).closest('form')
    const toggle = (action: string, source: string) =>
      screen.getByRole('button', { name: `${action}: ${source}` })
    // Every source is one folded row; what is typed once elsewhere is not on this page.
    expect(formOf(messages.mailExclude)?.hidden).toBe(true)
    expect(screen.queryByRole('region', { name: messages.team.title })).toBeNull()

    fireEvent.click(toggle(messages.sourceLink, messages.mailTitle))
    expect(formOf(messages.mailExclude)?.hidden).toBe(false)
    expect(screen.getByText(messages.mailIntro)).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: `${messages.sourceLink}: Jira` }))
    expect(formOf(messages.mailExclude)?.hidden).toBe(true)
    expect(formOf(messages.feedFields.projects)?.hidden).toBe(false)
    fireEvent.click(toggle(messages.close, 'Jira'))
    expect(formOf(messages.feedFields.projects)?.hidden).toBe(true)

    // The parts of the settings are moved through with the arrows too, round the row.
    const links = screen.getByRole('tab', { name: messages.settingsParts.links })
    fireEvent.keyDown(links, { key: 'ArrowLeft' })
    expect(await screen.findByRole('region', { name: messages.models.title })).toBeTruthy()
    expect(document.activeElement?.textContent).toBe(messages.settingsParts.advanced)
    fireEvent.keyDown(screen.getByRole('tab', { name: messages.settingsParts.advanced }), {
      key: 'ArrowRight',
    })
    fireEvent.keyDown(links, { key: 'a' })
    await screen.findByText(messages.mailNotConfigured)
    fireEvent.click(screen.getByRole('tab', { name: messages.settingsParts.team }))
    expect(await screen.findByRole('region', { name: messages.team.title })).toBeTruthy()
    expect(screen.queryByText(messages.mailNotConfigured)).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: messages.settingsParts.advanced }))
    expect(await screen.findByRole('region', { name: messages.models.title })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: messages.settingsParts.links }))
    expect(await screen.findByText(messages.mailNotConfigured)).toBeTruthy()
  })
})

describe('documents of a project', () => {
  it('shows when they were last converted and converts them on request', async () => {
    const state = vi
      .fn<OctoApi['documentsState']>()
      .mockResolvedValueOnce(ok(documentsView({ cursor: null, lastRun: null })))
      .mockResolvedValue(ok(documentsView({ cursor: documentsRun.at, lastRun: documentsRun })))
    const { api } = fakeApi({ documentsState: state })
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))

    expect(await screen.findByText(messages.documentsNever)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: messages.documentsConvert }))

    expect(await screen.findByText(/2 aggiornati, 5 già pronti/)).toBeTruthy()
    expect(api.convertDocuments).toHaveBeenCalledWith('p-1')
  })

  it('says who converted them from another computer, and who is converting now', async () => {
    const giovanni = { name: 'Giovanni', computer: 'mac-di-giovanni' }
    const state = { cursor: null, lastRun: { ...documentsRun, by: giovanni } }
    const { api } = fakeApi({
      documentsState: async () => ok({ state, readBy: giovanni, readingBy: giovanni }),
    })
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))

    const who = messages.elsewhere.who(giovanni)
    expect(await screen.findByText(messages.elsewhere.read(who))).toBeTruthy()
    expect(screen.getByText(messages.elsewhere.reading(who))).toBeTruthy()
  })

  it('explains a conversion that failed or could not start', async () => {
    const failed = { ...documentsRun, error: 'source_config_invalid' as const }
    const { api } = fakeApi({
      documentsState: async () => ok(documentsView({ cursor: null, lastRun: failed })),
      convertDocuments: async () => ({ ok: false, code: 'source_busy' }),
    })
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))

    expect(await screen.findByText(/uno dei due non è valido/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: messages.documentsConvert }))
    expect(await screen.findByText('Una lettura è già in corso.')).toBeTruthy()
  })

  it('says so when the state cannot be loaded', async () => {
    const { api } = fakeApi({ documentsState: async () => ({ ok: false, code: 'unexpected' }) })
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.sourcesTab }))
    expect(await screen.findByText('Qualcosa non ha funzionato. Riprova.')).toBeTruthy()
  })
})
