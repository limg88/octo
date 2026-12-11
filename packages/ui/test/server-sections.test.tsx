// @vitest-environment jsdom
import type { ServerFeedView } from '@octo/application'
import type { Delegation, Project, ProjectIndicators } from '@octo/domain'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi } from '../src/api.ts'
import { messages } from '../src/messages.ts'
import { ServerEvidenceClassView } from '../src/ServerEvidenceClassView.tsx'
import { ServerSheetView } from '../src/ServerSheetView.tsx'
import { ServerSourcesView } from '../src/ServerSourcesView.tsx'
import { ServerTicketsView } from '../src/ServerTicketsView.tsx'
import { servedByServerAs } from '../src/sections.ts'

afterEach(cleanup)

const ok = <T,>(value: T) => ({ ok: true as const, value })
const aurora: Project = {
  id: 'aurora',
  name: 'Aurora',
  folder: '',
  addedAt: '',
  shared: true,
  role: 'owner',
}
const sheet = messages.serverSheet
const sources = messages.serverSources

describe('what the server offers of a shared project', () => {
  it('is everything it serves for who works on it, and the figures alone for who is responsible for its unit', () => {
    expect(servedByServerAs('owner').sections).toEqual([
      'today',
      'ask',
      'deliverables',
      'dashboard',
      'sheet',
      'sources',
    ])
    expect(servedByServerAs('delegate').sections).toContain('sources')
    expect(servedByServerAs('bu_manager').sections).toEqual(['sheet'])
    expect(servedByServerAs(undefined).local).toBe(false)
  })
})

describe('the sheet of a shared project', () => {
  const figures: ProjectIndicators = {
    period: '2026-11',
    publishedAt: '2026-11-21T10:00:00.000Z',
    codes: [
      {
        code: 'PRJ000101',
        name: 'Aurora',
        ordered: 98000,
        invoiced: 45000,
        recognized: 41000,
        toInvoice: 53000,
        recognizedShare: 0.42,
      },
      {
        code: 'PRJ000102',
        name: 'Aurora 2',
        ordered: null,
        invoiced: null,
        recognized: null,
        toInvoice: null,
        recognizedShare: null,
      },
    ],
    total: {
      ordered: 98000,
      invoiced: 45000,
      recognized: 41000,
      toInvoice: 53000,
      recognizedShare: 0.42,
    },
  }

  it('shows the figures of each project code and their total, and says who computed them', async () => {
    const api = { projectIndicators: vi.fn(async () => ok(figures)) } as unknown as OctoApi
    render(<ServerSheetView api={api} project={aurora} />)

    const first = await screen.findByRole('row', { name: /PRJ000101 · Aurora/ })
    expect(first.textContent).toContain('53.000,00')
    expect(first.textContent).toContain('42%')
    expect(screen.getByRole('row', { name: /PRJ000102/ }).textContent).toContain(sheet.unknown)
    expect(screen.getByRole('row', { name: new RegExp(sheet.total) })).toBeTruthy()
    expect(screen.getByText(sheet.asOf('2026-11'))).toBeTruthy()
    expect(screen.getByText(sheet.computed)).toBeTruthy()
  })

  it('says so when nothing was published yet, and why when it cannot be read', async () => {
    const empty = { ...figures, period: null, codes: [] }
    const { unmount } = render(
      <ServerSheetView
        api={{ projectIndicators: async () => ok(empty) } as unknown as OctoApi}
        project={aurora}
      />,
    )
    expect(await screen.findByText(sheet.nothing)).toBeTruthy()
    unmount()

    const denied = {
      projectIndicators: async () => ({ ok: false, code: 'access_denied' }),
    } as unknown as OctoApi
    render(<ServerSheetView api={denied} project={aurora} />)
    expect(await screen.findByRole('alert')).toBeTruthy()
  })
})

describe('the sources and the delegations of a shared project', () => {
  const read: ServerFeedView = {
    feed: 'jira',
    configured: true,
    mine: false,
    holders: ['Lucia Bruno'],
    last: {
      feed: 'jira',
      at: '2026-11-21T10:00:00.000Z',
      outcome: 'credential_expired',
      written: 0,
      unchanged: 0,
      by: { id: 'u-l', name: 'Lucia Bruno' },
      error: 'feed_credential_refused',
    },
  }
  const never: ServerFeedView = {
    feed: 'ado',
    configured: true,
    mine: false,
    holders: [],
    last: null,
  }
  const given: Delegation = {
    delegate: 'lucia@example.test',
    by: { id: 'u-p', name: 'Paola Verdi', address: 'pm@example.test' },
    at: '2026-11-21T10:00:00.000Z',
  }

  function setup(overrides: Partial<OctoApi> = {}) {
    const api = {
      serverFeeds: vi.fn(async () => ok([read, never])),
      delegations: vi.fn(async () => ok([given])),
      keepFeedCredential: vi.fn(async () => ok([{ ...read, mine: true }, never])),
      forgetFeedCredential: vi.fn(async () => ok([read, never])),
      delegate: vi.fn(async () => ok([given, { ...given, delegate: 'marco@example.test' }])),
      takeBackDelegation: vi.fn(async () => ok([])),
      ...overrides,
    } as unknown as OctoApi
    return api
  }

  it('says how the last reading of each feed went, and whose credential must be renewed', async () => {
    render(<ServerSourcesView api={setup()} project={aurora} />)

    const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement
    expect(jira.textContent).toContain('la deve rinnovare Lucia Bruno')
    expect(jira.textContent).toContain(sources.holders(['Lucia Bruno']))
    expect((screen.getByText('Azure DevOps').closest('li') as HTMLElement).textContent).toContain(
      'mai letta',
    )
  })

  it('marks a feed never read as a state, and says where its token is taken from', async () => {
    render(<ServerSourcesView api={setup()} project={aurora} />)
    const ado = (await screen.findByText('Azure DevOps')).closest('li') as HTMLElement
    expect(within(ado).getByText('mai letta').className).toContain('status')
    for (const never of screen.getAllByText('mai letta'))
      expect(never.className).toContain('status')

    fireEvent.click(within(ado).getByRole('button', { name: sources.give }))
    fireEvent.click(within(ado).getByRole('button', { name: messages.feedHelpTitle.ado }))
    expect(within(ado).getByRole('note').textContent).toContain('Personal access tokens')
  })

  it('takes a credential typed once, with the account it enters with, and shows it no more', async () => {
    const api = setup()
    render(<ServerSourcesView api={api} project={aurora} />)
    const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement

    fireEvent.click(within(jira).getByRole('button', { name: sources.give }))
    const keep = within(jira).getByRole('button', { name: sources.keep }) as HTMLButtonElement
    expect(keep.disabled).toBe(true)
    fireEvent.change(within(jira).getByLabelText(sources.secret), {
      target: { value: 'token-segreto' },
    })
    fireEvent.change(within(jira).getByLabelText(sources.account), {
      target: { value: ' altro@example.test ' },
    })
    fireEvent.click(keep)

    await waitFor(() => expect(within(jira).queryByLabelText(sources.secret)).toBeNull())
    expect(api.keepFeedCredential).toHaveBeenCalledWith(
      'aurora',
      'jira',
      'token-segreto',
      'altro@example.test',
    )
    expect(screen.queryByDisplayValue('token-segreto')).toBeNull()
    // Now it is theirs: it can be renewed, or taken away.
    fireEvent.click(within(jira).getByRole('button', { name: sources.forget }))
    await waitFor(() => expect(api.forgetFeedCredential).toHaveBeenCalledWith('aurora', 'jira'))
  })

  it('says why a credential was not kept, and keeps the form open', async () => {
    const api = setup({
      keepFeedCredential: async () => ({ ok: false, code: 'feed_credential_refused' }),
    })
    render(<ServerSourcesView api={api} project={aurora} />)
    const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement

    fireEvent.click(within(jira).getByRole('button', { name: sources.give }))
    fireEvent.change(within(jira).getByLabelText(sources.secret), {
      target: { value: 'sbagliato' },
    })
    fireEvent.click(within(jira).getByRole('button', { name: sources.keep }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(within(jira).getByLabelText(sources.secret)).toBeTruthy()
  })

  describe('what a feed reads, set from the web', () => {
    const unset: ServerFeedView = { ...never, feed: 'jira', configured: false }
    const set: ServerFeedView = { ...never, configured: true }
    const notLinked = {
      feed: 'jira',
      config: null,
      suggestedFolder: '_octo/fonti/Jira',
      suggestedOwner: 'pm@example.test',
      hasSecret: false,
      state: { cursor: null, lastRun: null },
      readBy: null,
      readingBy: null,
    }
    const linked = {
      ...notLinked,
      hasSecret: true,
      config: {
        since: '2026-01-01',
        targetFolder: '_octo/fonti/Jira',
        site: 'demo',
        email: 'pm@example.test',
        projects: ['AUR'],
      },
    }
    const withFeed = (overrides: Partial<OctoApi> = {}) =>
      setup({
        serverFeeds: vi.fn(async () => ok([unset, set])),
        feed: vi.fn(async () => ok(notLinked)),
        saveFeed: vi.fn(async () => ok(linked)),
        onSourcesChanged: () => () => undefined,
        ...overrides,
      } as Partial<OctoApi>)

    it('asks no credential for a feed nobody set, and offers to link it', async () => {
      render(<ServerSourcesView api={withFeed()} project={aurora} />)
      const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement
      const ado = screen.getByText('Azure DevOps').closest('li') as HTMLElement

      expect(within(jira).queryByRole('button', { name: sources.give })).toBeNull()
      expect(within(jira).getByText(sources.notConfigured).className).toContain('status')
      expect(within(jira).getByRole('button', { name: sources.link })).toBeTruthy()
      // A feed the project names is asked a credential, and what it reads can be changed.
      expect(within(ado).getByRole('button', { name: sources.give })).toBeTruthy()
      expect(within(ado).getByRole('button', { name: sources.scope })).toBeTruthy()
    })

    it('opens the form of the desktop, with the address of who is signed in, and reads the feeds again once saved', async () => {
      const api = withFeed()
      render(<ServerSourcesView api={api} project={aurora} />)
      const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement

      fireEvent.click(within(jira).getByRole('button', { name: sources.link }))
      const site = await within(jira).findByLabelText(messages.feedFields.site)
      expect(api.feed).toHaveBeenCalledWith('aurora', 'jira')
      const email = within(jira).getByLabelText(messages.feedFields.email) as HTMLInputElement
      expect(email.value).toBe('pm@example.test')
      expect(within(jira).getByText(messages.feedSecretHintServer)).toBeTruthy()

      fireEvent.change(site, { target: { value: 'demo' } })
      fireEvent.change(within(jira).getByLabelText(messages.feedFields.projects), {
        target: { value: 'AUR' },
      })
      fireEvent.change(within(jira).getByLabelText(messages.feedSecret.jira), {
        target: { value: 'token-segreto' },
      })
      fireEvent.click(within(jira).getByRole('button', { name: messages.feedSave }))

      await waitFor(() => expect(api.saveFeed).toHaveBeenCalled())
      expect(vi.mocked(api.saveFeed).mock.calls[0]?.slice(0, 2)).toEqual(['aurora', 'jira'])
      await waitFor(() => expect(api.serverFeeds).toHaveBeenCalledTimes(2))

      fireEvent.click(within(jira).getByRole('button', { name: sources.closeScope }))
      expect(within(jira).queryByLabelText(messages.feedFields.site)).toBeNull()
    })

    it('says the credential is kept by the server, not by this computer', async () => {
      const api = withFeed({
        serverFeeds: vi.fn(async () => ok([{ ...unset, configured: true, mine: true }])),
        feed: vi.fn(async () => ok(linked)),
      } as Partial<OctoApi>)
      render(<ServerSourcesView api={api} project={aurora} />)
      const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement

      fireEvent.click(within(jira).getByRole('button', { name: sources.scope }))

      expect(await within(jira).findByText(messages.feedSecretKeptServer)).toBeTruthy()
      expect(within(jira).queryByText(messages.feedSecretKept)).toBeNull()
    })

    it('offers nothing to set where the server does not serve it', async () => {
      const api = withFeed({ serves: (_id, operation) => operation !== 'saveFeed' })
      render(<ServerSourcesView api={api} project={aurora} />)
      const jira = (await screen.findByText('Jira')).closest('li') as HTMLElement

      expect(within(jira).queryByRole('button', { name: sources.link })).toBeNull()
      expect(within(jira).queryByRole('button', { name: sources.give })).toBeNull()
    })
  })

  it('says so when the server reads no feed by itself', async () => {
    const off = setup({
      serverFeeds: async () => ({ ok: false, code: 'secret_store_unavailable' }),
    })
    render(<ServerSourcesView api={off} project={aurora} />)

    expect(await screen.findByText(sources.feedsOff)).toBeTruthy()
    expect(screen.queryByText('Jira')).toBeNull()
  })

  it('lets the owner give and take back a delegation', async () => {
    const api = setup()
    render(<ServerSourcesView api={api} project={aurora} />)

    expect(await screen.findByText('lucia@example.test')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(sources.delegate), {
      target: { value: 'marco@example.test' },
    })
    fireEvent.click(screen.getByRole('button', { name: sources.giveDelegation }))
    expect(await screen.findByText('marco@example.test')).toBeTruthy()
    expect(api.delegate).toHaveBeenCalledWith('aurora', 'marco@example.test')

    fireEvent.click(screen.getAllByRole('button', { name: sources.takeBack })[0] as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: sources.takeBackYes }))
    expect(await screen.findByText(sources.noDelegations)).toBeTruthy()
  })

  it('warns, without stopping, of a delegate outside the domain of who delegates', async () => {
    const api = setup()
    render(<ServerSourcesView api={api} project={aurora} ownAddress="pm@example.test" />)
    await screen.findByText('lucia@example.test')
    const field = screen.getByLabelText(sources.delegate)
    fireEvent.change(field, { target: { value: 'marco@example.test' } })
    expect(screen.queryByText(sources.delegateOutside('example.org'))).toBeNull()

    fireEvent.change(field, { target: { value: 'marco@example.org' } })
    expect(screen.getByText(sources.delegateOutside('example.org'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: sources.giveDelegation }))
    await waitFor(() => expect(api.delegate).toHaveBeenCalledWith('aurora', 'marco@example.org'))
  })

  it('takes a delegation back only once the owner confirmed', async () => {
    const api = setup()
    render(<ServerSourcesView api={api} project={aurora} />)
    await screen.findByText('lucia@example.test')

    fireEvent.click(screen.getByRole('button', { name: sources.takeBack }))
    expect(screen.getByText(sources.takeBackConfirm('lucia@example.test'))).toBeTruthy()
    expect(api.takeBackDelegation).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: messages.cancel }))
    expect(screen.queryByText(sources.takeBackConfirm('lucia@example.test'))).toBeNull()
    expect(api.takeBackDelegation).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: sources.takeBack }))
    fireEvent.click(screen.getByRole('button', { name: sources.takeBackYes }))
    expect(await screen.findByText(sources.noDelegations)).toBeTruthy()
    expect(api.takeBackDelegation).toHaveBeenCalledWith('aurora', 'lucia@example.test')
  })

  it('shows a delegate the delegations, and no way to give or take one', async () => {
    render(<ServerSourcesView api={setup()} project={{ ...aurora, role: 'delegate' }} />)

    expect(await screen.findByText('lucia@example.test')).toBeTruthy()
    expect(screen.queryByRole('button', { name: sources.takeBack })).toBeNull()
    expect(screen.queryByLabelText(sources.delegate)).toBeNull()
  })
})

describe('the tickets and the classes of the evidence of a shared project', () => {
  const ticket = {
    key: 'AUR-1',
    fields: {},
    discrepancies: [
      {
        key: 'AUR-1',
        field: 'state' as const,
        kind: 'same_moment' as const,
        said: [
          { origin: 'api' as const, value: 'Done', at: '2026-11-20T10:00:00.000Z' },
          { origin: 'export' as const, value: null, at: null },
        ],
      },
    ],
  }
  const words = messages.serverTickets

  it('shows where the sources disagree, and keeps an export only after showing what it reads', async () => {
    const previewTicketExport = vi.fn(async (_id: string, _text: string, mapping: unknown) =>
      ok({
        columns: ['Chiave', 'Stato'],
        events: mapping === null ? null : 2,
        tickets: ['AUR-1', 'AUR-2'],
        rejects: [{ row: 3, reason: 'no_key' as const }],
      }),
    )
    const takeTicketExport = vi.fn(async () => ok({ added: 2, rejects: [] }))
    const tickets = vi.fn(async () => ok([ticket]))
    const api = { tickets, previewTicketExport, takeTicketExport } as unknown as OctoApi
    render(<ServerTicketsView api={api} project={aurora} />)

    const row = await screen.findByRole('row', { name: /AUR-1/ })
    expect(row.textContent).toContain(`${words.origins.api}: Done`)
    expect(row.textContent).toContain(
      `${words.origins.export}: ${words.emptied} (${words.undated})`,
    )

    const file = new File(['Chiave;Stato\nAUR-1;Done\n'], 'export.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText(words.file), { target: { files: [file] } })
    const key = await screen.findByLabelText(words.key)
    // Nothing is read until the column of the key is said.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: words.preview }).disabled).toBe(
      true,
    )
    fireEvent.change(key, { target: { value: 'Chiave' } })
    fireEvent.change(screen.getByLabelText(words.columnOf(words.fields.state ?? '')), {
      target: { value: 'Stato' },
    })
    fireEvent.click(screen.getByRole('button', { name: words.preview }))
    expect(await screen.findByText(words.previewed(2, 2, 1))).toBeTruthy()
    expect(takeTicketExport).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: words.take }))
    expect(await screen.findByText(words.taken(2, 0))).toBeTruthy()
    expect(takeTicketExport).toHaveBeenCalledWith('aurora', expect.stringContaining('AUR-1;Done'), {
      key: 'Chiave',
      at: null,
      fields: { state: 'Stato' },
    })
    expect(tickets).toHaveBeenCalledTimes(2)
  })

  it('says when no source disagrees, and why the tickets cannot be read', async () => {
    const none = {
      tickets: async () => ok([{ ...ticket, discrepancies: [] }]),
    } as unknown as OctoApi
    const { unmount } = render(<ServerTicketsView api={none} project={aurora} />)
    expect(await screen.findByText(words.none)).toBeTruthy()
    unmount()

    const denied = {
      tickets: async () => ({ ok: false, code: 'access_denied' }),
    } as unknown as OctoApi
    render(<ServerTicketsView api={denied} project={aurora} />)
    expect(await screen.findByRole('alert')).toBeTruthy()
  })

  it('lets the owner say which files may be shown to the client, found by their name', async () => {
    const files = [
      { id: 'e-1', path: 'wiki/stato.md', sha256: 'a', revision: 1 },
      { id: 'e-2', path: 'contratti/offerta.md', sha256: 'b', revision: 2, class: 'cliente' },
      { path: '_octo/posta/2026-12/a1b2.md', title: 'Penali di ritardo' },
    ]
    const classifyEvidence = vi.fn(async (_id: string, path: string, as: string) =>
      ok({ path, class: as }),
    )
    const api = { evidenceClasses: async () => ok(files), classifyEvidence } as unknown as OctoApi
    const labels = messages.serverEvidence
    render(<ServerEvidenceClassView api={api} project={aurora} />)

    const state = await screen.findByLabelText<HTMLSelectElement>(labels.classOf('wiki/stato.md'))
    expect(state.value).toBe('interna')
    expect(
      screen.getByLabelText<HTMLSelectElement>(labels.classOf('contratti/offerta.md')).value,
    ).toBe('cliente')

    // How many there are is said before the list; a text is named by its title, and found by it.
    expect(screen.getByText(labels.count(3, 3))).toBeTruthy()
    expect(screen.getByText('Penali di ritardo')).toBeTruthy()
    expect(screen.getByLabelText(labels.classOf('Penali di ritardo'))).toBeTruthy()

    fireEvent.change(state, { target: { value: 'cliente' } })
    await waitFor(() => expect(state.value).toBe('cliente'))
    expect(classifyEvidence).toHaveBeenCalledWith('aurora', 'wiki/stato.md', 'cliente')

    fireEvent.change(screen.getByLabelText(labels.search), { target: { value: 'offerta' } })
    expect(screen.queryByLabelText(labels.classOf('wiki/stato.md'))).toBeNull()
    expect(screen.getByText(labels.count(1, 3))).toBeTruthy()
    fireEvent.change(screen.getByLabelText(labels.search), { target: { value: 'penali' } })
    expect(screen.getByText('Penali di ritardo')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(labels.search), { target: { value: 'nessuno' } })
    expect(screen.getByText(labels.none)).toBeTruthy()
  })
})
