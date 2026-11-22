// @vitest-environment jsdom
import type { ServerFeedView } from '@octo/application'
import type { Delegation, Project, ProjectIndicators } from '@octo/domain'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi } from '../src/api.ts'
import { messages } from '../src/messages.ts'
import { ServerSheetView } from '../src/ServerSheetView.tsx'
import { ServerSourcesView } from '../src/ServerSourcesView.tsx'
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
  const never: ServerFeedView = { feed: 'ado', mine: false, holders: [], last: null }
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
    expect(await screen.findByText(sources.noDelegations)).toBeTruthy()
  })

  it('shows a delegate the delegations, and no way to give or take one', async () => {
    render(<ServerSourcesView api={setup()} project={{ ...aurora, role: 'delegate' }} />)

    expect(await screen.findByText('lucia@example.test')).toBeTruthy()
    expect(screen.queryByRole('button', { name: sources.takeBack })).toBeNull()
    expect(screen.queryByLabelText(sources.delegate)).toBeNull()
  })
})
