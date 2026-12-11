// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '../src/App.tsx'
import { draftsOf, keepDraft, keptDraft } from '../src/kept-draft.ts'
import { messages } from '../src/messages.ts'
import { fakeApi } from './support/fake-api.ts'

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
})

const composer = async () => {
  fireEvent.click(await screen.findByRole('tab', { name: messages.ask }))
  return screen.findByPlaceholderText<HTMLTextAreaElement>(messages.askPlaceholder)
}

describe('the question being written in «Chiedi»', () => {
  it('is still there after the page is loaded again, until it is asked', async () => {
    const first = render(<App api={fakeApi().api} />)
    fireEvent.change(await composer(), { target: { value: 'Quando è il collaudo' } })
    first.unmount()

    render(<App api={fakeApi().api} />)
    const field = await composer()
    expect(field.value).toBe('Quando è il collaudo')

    fireEvent.click(screen.getByRole('button', { name: messages.askSubmit }))
    await waitFor(() => expect(field.value).toBe(''))
    cleanup()
    render(<App api={fakeApi().api} />)
    expect((await composer()).value).toBe('')
  })

  it('is forgotten when the person signs out, and is never shown to another person', async () => {
    render(<App api={fakeApi().api} />)
    fireEvent.change(await composer(), { target: { value: 'Una domanda riservata' } })
    fireEvent.click(screen.getByRole('button', { name: messages.session.signOut }))
    await screen.findByRole('button', { name: messages.session.signIn })
    expect(keptDraft('ask.p-1')).toBe('')

    // A sign-in that ended keeps the draft for who comes back, not for somebody else.
    keepDraft('ask.p-1', 'Di chi era entrato prima')
    draftsOf('un-altra-persona')
    expect(keptDraft('ask.p-1')).toBe('')
    keepDraft('ask.p-1', 'Mia')
    draftsOf('un-altra-persona')
    expect(keptDraft('ask.p-1')).toBe('Mia')
  })
})
