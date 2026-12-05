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
      signIn: { token: () => 't', start: async () => {}, complete: async () => null, signOut() {} },
      fetch: async () => new Response('{}'),
    })

    expect(api.serves?.('aurora', 'todayView')).toBe(true)
    expect(api.serves?.('aurora', 'fill')).toBe(false)
    expect(api.serves?.('aurora', 'saveDeliverableKind')).toBe(false)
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
