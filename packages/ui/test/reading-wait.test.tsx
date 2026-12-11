// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ReadingWait } from '../src/api.ts'
import { messages } from '../src/messages.ts'
import { ReadingWaitLine } from '../src/ReadingWaitLine.tsx'

afterEach(cleanup)
const text = messages.readingWait

function listenedApi() {
  let listener: ((projectId: string, state: ReadingWait | null) => void) | null = null
  return {
    api: {
      onReadingState(next: (projectId: string, state: ReadingWait | null) => void) {
        listener = next
        return () => {
          listener = null
        }
      },
    },
    tell: (projectId: string, state: ReadingWait | null) => act(() => listener?.(projectId, state)),
    listening: () => listener !== null,
  }
}

describe('where a reading asked of the server is, said on the page', () => {
  it('says it waits in line, then that it is being made, then nothing', () => {
    const { api, tell } = listenedApi()
    render(<ReadingWaitLine api={api} projectId="aurora" />)
    expect(screen.queryByRole('status')).toBeNull()

    tell('aurora', { status: 'queued', by: 'Paola Verdi' })
    expect(screen.getByRole('status').textContent).toBe(text.queued('Paola Verdi'))
    tell('aurora', { status: 'running', by: 'Paola Verdi' })
    expect(screen.getByRole('status').textContent).toBe(text.running('Paola Verdi'))
    tell('aurora', null)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says nothing of a reading of another project, and stops listening when it goes', () => {
    const { api, tell, listening } = listenedApi()
    const view = render(<ReadingWaitLine api={api} projectId="aurora" />)
    tell('borea', { status: 'queued', by: 'Dario Conti' })
    expect(screen.queryByRole('status')).toBeNull()
    view.unmount()
    expect(listening()).toBe(false)
  })

  it('shows nothing where no server reads', () => {
    render(<ReadingWaitLine api={{}} projectId="aurora" />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
