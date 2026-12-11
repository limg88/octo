// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '../src/App.tsx'
import { messages } from '../src/messages.ts'
import type { Addresses } from '../src/place.ts'
import { answered, aurora, boreale, fakeApi, ok } from './support/fake-api.ts'

afterEach(cleanup)

/** An address bar a test can read and move: what was pushed, the title, and the back button. */
function fakeAddresses(start = '/') {
  const steps = [start]
  let at = 0
  let title = ''
  const listeners = new Set<(path: string) => void>()
  const addresses: Addresses = {
    path: () => steps[at] ?? '/',
    go(path, how) {
      if (how === 'push') {
        steps.splice(at + 1)
        steps.push(path)
        at += 1
      } else steps[at] = path
    },
    title(text) {
      title = text
    },
    onBack(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    addresses,
    steps,
    title: () => title,
    back() {
      at -= 1
      for (const listener of listeners) listener(steps[at] ?? '/')
    },
  }
}

const selectedTab = (): string | null =>
  screen.getAllByRole('tab').find((tab) => tab.getAttribute('aria-selected') === 'true')
    ?.textContent ?? null

describe('the address of where the person is', () => {
  it('opens Octo on the project and the section the address names', async () => {
    const { api } = fakeApi({ listProjects: async () => ok([aurora, boreale]) })
    const bar = fakeAddresses('/progetti/p-2/chiedi')
    render(<App api={api} addresses={bar.addresses} />)

    expect(await screen.findByRole('heading', { name: 'Boreale' })).toBeTruthy()
    expect(selectedTab()).toBe(messages.ask)
    expect(bar.addresses.path()).toBe('/progetti/p-2/chiedi')
    expect(bar.title()).toBe('Chiedi · Boreale · Octo')
  })

  it('names the first project when the address names none, with no step to come back to', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses()
    render(<App api={api} addresses={bar.addresses} />)

    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/oggi'))
    expect(bar.steps).toHaveLength(1)
  })

  it('follows the person from a section to the next, and comes back with the back button', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses()
    render(<App api={api} addresses={bar.addresses} />)

    fireEvent.click(await screen.findByRole('tab', { name: messages.deliverablesTab }))
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/deliverable'))
    expect(bar.title()).toBe('Deliverable · Aurora · Octo')

    act(() => bar.back())
    await waitFor(() => expect(selectedTab()).toMatch(/^Oggi/))
    expect(bar.addresses.path()).toBe('/progetti/p-1/oggi')
  })

  it('names the conversation in view, and opens on it again', async () => {
    const { api } = fakeApi({
      listQuestions: async () => ok([{ ...answered, conversationId: 'c-1' }]),
    })
    const bar = fakeAddresses()
    const first = render(<App api={api} addresses={bar.addresses} />)
    fireEvent.click(await screen.findByRole('tab', { name: messages.ask }))
    fireEvent.click(await screen.findByRole('button', { name: /Quando consegniamo/ }))
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/chiedi/c-1'))
    first.unmount()

    // A reload: the same address, a page that knows nothing else.
    const again = fakeAddresses('/progetti/p-1/chiedi/c-1')
    render(<App api={api} addresses={again.addresses} />)
    expect(await screen.findByText('12 dicembre')).toBeTruthy()
    expect(again.addresses.path()).toBe('/progetti/p-1/chiedi/c-1')
  })

  it('names the register of the risks inside «Oggi» and the register inside «Deliverable»', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses('/progetti/p-1/oggi/rischi')
    render(<App api={api} addresses={bar.addresses} />)

    expect(await screen.findByRole('button', { name: messages.risks.back })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: messages.risks.back }))
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/oggi'))

    fireEvent.click(screen.getByRole('tab', { name: messages.deliverablesTab }))
    fireEvent.click(await screen.findByRole('button', { name: messages.deliverableRegister }))
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/deliverable/registro'))
  })

  it('names the part of «Commessa» in view', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses('/progetti/p-1/commessa/fatturazione')
    render(<App api={api} addresses={bar.addresses} />)

    const billing = await screen.findByRole('tab', { name: messages.sheet.parts.billing })
    await waitFor(() => expect(billing.getAttribute('aria-selected')).toBe('true'))
    fireEvent.click(screen.getByRole('tab', { name: messages.sheet.parts.summary }))
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/commessa'))
  })

  it('opens the first page of a project the address names with a section that is not there', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses('/progetti/p-1/altrove')
    render(<App api={api} addresses={bar.addresses} />)
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/oggi'))
    expect(screen.getByText(messages.placeMissing)).toBeTruthy()
  })

  it('says the same of a project that is not theirs, without telling whether it exists', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses('/progetti/di-un-altro/chiedi')
    render(<App api={api} addresses={bar.addresses} />)
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/oggi'))
    expect(screen.getByText(messages.placeMissing)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: messages.close }))
    expect(screen.queryByText(messages.placeMissing)).toBeNull()
  })

  it('says nothing of an address that names a project and no section, nor of one that is there', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses('/progetti/p-1')
    render(<App api={api} addresses={bar.addresses} />)
    await waitFor(() => expect(bar.addresses.path()).toBe('/progetti/p-1/oggi'))
    expect(screen.queryByText(messages.placeMissing)).toBeNull()
  })

  it('leaves neither the address nor the title of who signed out', async () => {
    const { api } = fakeApi()
    const bar = fakeAddresses('/progetti/p-1/chiedi')
    render(<App api={api} addresses={bar.addresses} />)
    await screen.findByRole('heading', { name: 'Aurora' })
    expect(bar.title()).toBe('Chiedi · Aurora · Octo')

    fireEvent.click(screen.getByRole('button', { name: messages.session.signOut }))
    expect(await screen.findByRole('button', { name: messages.session.signIn })).toBeTruthy()
    expect(bar.addresses.path()).toBe('/')
    expect(bar.title()).toBe('Octo')
  })

  it('goes back to the sign-in when the server no longer takes it, and says why', async () => {
    let end = () => {}
    const { api } = fakeApi({
      onSessionEnded: (listener) => {
        end = listener
        return () => {}
      },
    })
    render(<App api={api} />)
    await screen.findByRole('heading', { name: 'Aurora' })

    act(() => end())

    expect(await screen.findByText(messages.session.ended)).toBeTruthy()
    expect(screen.getByRole('button', { name: messages.session.signIn })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Aurora' })).toBeNull()
  })
})
