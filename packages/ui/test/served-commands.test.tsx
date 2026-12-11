// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '../src/App.tsx'
import type { OctoApi } from '../src/api.ts'
import { createHttpApi } from '../src/http-api.ts'
import { messages } from '../src/messages.ts'
import { SERVED_BY_SERVER } from '../src/sections.ts'
import { aurora, fakeApi, OWN_KIND, ok } from './support/fake-api.ts'

afterEach(cleanup)

const shared = { ...aurora, folder: '', shared: true, role: 'owner' as const }
/** What only the app on a computer does: the server, asked, says it does not serve it. */
const OF_THE_COMPUTER: ReadonlyArray<keyof OctoApi> = [
  'fill',
  'saveDeliverableKind',
  'saveDeliverableInstructions',
  'correctKind',
  'kindTemplates',
  'runScripted',
]

describe('the commands of what a server does not serve', () => {
  it('are said by the api over HTTP, operation by operation', () => {
    const api = createHttpApi({
      origin: '',
      signIn: {
        token: () => 't',
        start: async () => {},
        complete: async () => null,
        signOut() {},
        adopt: async () => true,
        onEnded: () => () => undefined,
        failure: () => null,
      },
      fetch: async () => new Response('{}'),
    })

    expect(api.serves?.('aurora', 'todayView')).toBe(true)
    expect(api.serves?.('aurora', 'runScripted')).toBe(false)
    expect(api.serves?.('aurora', 'saveDeliverableKind')).toBe(false)
  })

  it('asks the server what a feed reads, to set it, to search it and to read it now', async () => {
    const asked: Array<[string, string, unknown]> = []
    const api = createHttpApi({
      origin: '',
      signIn: {
        token: () => 't',
        start: async () => {},
        complete: async () => null,
        signOut() {},
        adopt: async () => true,
        onEnded: () => () => undefined,
        failure: () => null,
      },
      fetch: async (path, init) => {
        // A reading is put in line and then asked about: here it is over at the first asking.
        if (String(path).includes('/readings/r-')) return new Response('{"status":"done"}')
        asked.push([init?.method ?? 'GET', String(path), JSON.parse(String(init?.body ?? 'null'))])
        return new Response('{"reading":"r-1"}')
      },
    })
    const config = { since: '2026-01-01', targetFolder: 'f', site: 's', email: 'e', projects: [] }

    for (const operation of ['feed', 'saveFeed', 'feedChoices', 'syncFeed', 'fill'] as const) {
      expect(api.serves?.('aurora', operation)).toBe(true)
    }
    await api.feed('aurora', 'jira')
    await api.saveFeed('aurora', 'jira', config, 'token')
    await api.feedChoices('aurora', 'jira', config, null)
    await api.syncFeed('aurora', 'jira')
    await api.feedingStatus('aurora')
    await api.fill('aurora')
    await api.readTrackerSnapshot('aurora')
    await api.refreshTrackerSnapshot('aurora')
    await api.readTrackerHours('aurora', { from: '2026-11-01', to: '2026-11-30' })
    await api.team('aurora')
    await api.saveTeam('aurora', { people: [], periods: [] })
    await api.glossary('aurora')
    await api.saveGlossary('aurora', { entries: [], proposed: [] })

    expect(asked).toEqual([
      ['GET', '/api/projects/aurora/feeds/jira', null],
      ['PUT', '/api/projects/aurora/feeds/jira', { config, secret: 'token' }],
      ['POST', '/api/projects/aurora/feeds/jira/choices', { config, secret: null }],
      ['POST', '/api/projects/aurora/feeds/jira/readings', null],
      ['GET', '/api/projects/aurora/feeding', null],
      ['POST', '/api/projects/aurora/feeding', null],
      ['POST', '/api/projects/aurora/dashboard/readings', null],
      ['POST', '/api/projects/aurora/dashboard/refresh', null],
      ['POST', '/api/projects/aurora/hours/readings', { from: '2026-11-01', to: '2026-11-30' }],
      ['GET', '/api/projects/aurora/team', null],
      ['PUT', '/api/projects/aurora/team', { people: [], periods: [] }],
      ['GET', '/api/projects/aurora/glossary', null],
      ['PUT', '/api/projects/aurora/glossary', { entries: [], proposed: [] }],
    ])
  })

  it('are not offered on the page of the day and among the deliverables of a shared project', async () => {
    const { api } = fakeApi({
      listProjects: async () => ok([shared]),
      deliverableCatalog: async () =>
        ok([{ ...OWN_KIND, id: 'email-cliente', title: 'Email al cliente' }]),
      serves: (_projectId, operation) => !OF_THE_COMPUTER.includes(operation),
    })
    render(<App api={api} served={SERVED_BY_SERVER} />)

    expect(await screen.findByRole('button', { name: messages.risks.title })).toBeTruthy()
    expect(screen.queryByRole('button', { name: messages.today.readNow })).toBeNull()
    expect(screen.queryByRole('button', { name: /Impostazioni di «Oggi»/ })).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: messages.deliverablesTab }))
    fireEvent.click(await screen.findByRole('button', { name: 'Email al cliente' }))
    expect(await screen.findByRole('button', { name: messages.deliverableWrite })).toBeTruthy()
    expect(screen.queryByText(messages.deliverableProjectInstructions)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: messages.deliverableNew }))
    expect(screen.queryByRole('button', { name: messages.ownKindNew })).toBeNull()
  })

  it('are all offered where the api does not say what it serves, as on a computer', async () => {
    const { api } = fakeApi()
    render(<App api={api} />)

    expect(await screen.findByRole('button', { name: messages.today.readNow })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: messages.deliverablesTab }))
    expect(await screen.findByRole('button', { name: messages.ownKindNew })).toBeTruthy()
  })
})
