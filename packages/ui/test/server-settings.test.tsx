// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi } from '../src/api.ts'
import { messages } from '../src/messages.ts'
import { ServerSettings } from '../src/ServerSettings.tsx'
import { aurora } from './support/fake-api.ts'

const parts = messages.serverSettingsParts
afterEach(cleanup)

const ok = <T,>(value: T) => ({ ok: true as const, value })
const api = {
  serverSources: async () => ok({ feeds: [], delegates: [] }),
  tickets: async () => ok([]),
  evidenceClasses: async () => ok([]),
  projectRules: async () => ok(''),
  engineSettings: async () => ({ ok: false as const, code: 'unknown' as const }),
  // A server from before the people of a project were kept there.
  serves: (_id: string, operation: string) => operation !== 'team',
} as unknown as OctoApi

const shared = (role: string) => ({ ...aurora, shared: true, role }) as typeof aurora
const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent)

describe('the people of a shared project, in its settings', () => {
  const withPeople = {
    ...api,
    team: vi.fn(async () => ok({ people: [], periods: [] })),
    glossary: vi.fn(async () => ok({ entries: [], proposed: [] })),
    serves: (_id: string, operation: string) => operation !== 'proposeGlossary',
  } as unknown as OctoApi

  it('is a part of its own where the server keeps them, with the sections of the desktop', async () => {
    render(
      <ServerSettings api={withPeople} project={shared('owner')} at="persone" onAt={vi.fn()} />,
    )

    expect(tabs()).toContain(parts.people)
    expect(await screen.findByText(messages.team.title)).toBeTruthy()
    expect(withPeople.team).toHaveBeenCalledWith(aurora.id)
    expect(await screen.findByRole('button', { name: messages.glossary.title })).toBeTruthy()
    // What the server does not do is not offered: here nobody proposes words yet.
    expect(screen.queryByRole('button', { name: messages.glossary.propose })).toBeNull()
  })

  it('is not offered by a server that does not keep them, nor to who only sees the figures', () => {
    const none = { ...api, serves: () => false } as unknown as OctoApi
    render(<ServerSettings api={none} project={shared('owner')} at={null} onAt={vi.fn()} />)
    expect(tabs()).not.toContain(parts.people)
    cleanup()
    render(
      <ServerSettings api={withPeople} project={shared('bu_manager')} at={null} onAt={vi.fn()} />,
    )
    expect(tabs()).not.toContain(parts.people)
  })
})

describe('the settings of a shared project', () => {
  it('shows one part at a time, the first on opening, and says which one is open', () => {
    const onAt = vi.fn()
    render(<ServerSettings api={api} project={shared('owner')} at={null} onAt={onAt} />)
    expect(tabs()).toEqual([
      parts.sources,
      parts.tickets,
      parts.evidence,
      parts.rules,
      parts.server,
    ])
    expect(screen.getByRole('tab', { name: parts.sources }).getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(screen.queryByRole('heading', { name: messages.serverEvidence.title })).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: parts.evidence }))
    expect(screen.getByRole('heading', { name: messages.serverEvidence.title })).toBeTruthy()
    expect(onAt).toHaveBeenLastCalledWith('evidenze')
  })

  it('opens on the part the address names', () => {
    render(<ServerSettings api={api} project={shared('owner')} at="server" onAt={vi.fn()} />)
    expect(screen.getByRole('heading', { name: messages.serverEngine.title })).toBeTruthy()
    expect(screen.getByText(parts.serverNote)).toBeTruthy()
  })

  it('offers each person only the parts of their role', () => {
    render(<ServerSettings api={api} project={shared('bu_manager')} at="evidenze" onAt={vi.fn()} />)
    expect(tabs()).toEqual([parts.sources, parts.server])
    // A part that is not theirs is not opened by an address either.
    expect(screen.getByRole('tab', { name: parts.sources }).getAttribute('aria-selected')).toBe(
      'true',
    )
  })

  it('lets a delegate say what goes to the client, as the server does, and no plain member', () => {
    render(<ServerSettings api={api} project={shared('delegate')} at="evidenze" onAt={vi.fn()} />)
    expect(tabs()).toContain(parts.evidence)
    expect(screen.getByRole('heading', { name: messages.serverEvidence.title })).toBeTruthy()
    cleanup()
    render(<ServerSettings api={api} project={shared('member')} at={null} onAt={vi.fn()} />)
    expect(tabs()).not.toContain(parts.evidence)
  })

  it('lets only the owner change the codes of the project, which say whose it is', async () => {
    const withCodes = {
      ...api,
      projectCompany: async () =>
        ok({
          codes: ['PRJ000101'],
          published: { timesheets: null, orders: null, economics: null },
        }),
      saveProjectCodes: vi.fn(),
    } as unknown as OctoApi
    const save = messages.projectCodes.save
    render(<ServerSettings api={withCodes} project={shared('delegate')} at={null} onAt={vi.fn()} />)
    await screen.findByLabelText(messages.projectCodes.label)
    expect(screen.queryByRole('button', { name: save })).toBeNull()
    cleanup()
    render(<ServerSettings api={withCodes} project={shared('owner')} at={null} onAt={vi.fn()} />)
    expect(await screen.findByRole('button', { name: save })).toBeTruthy()
  })

  it('moves along the parts with the arrow keys', () => {
    render(<ServerSettings api={api} project={shared('member')} at={null} onAt={vi.fn()} />)
    fireEvent.keyDown(screen.getByRole('tab', { name: parts.sources }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: parts.tickets }).getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: parts.tickets }))
  })
})
