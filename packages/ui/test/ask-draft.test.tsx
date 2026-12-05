// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '../src/App.tsx'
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
})
