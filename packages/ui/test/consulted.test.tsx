import type { QuestionRecord } from '@octo/domain'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Consulted } from '../src/Consulted.tsx'
import { messages } from '../src/messages.ts'

const text = messages.consulted
const record = (change: Partial<QuestionRecord>): QuestionRecord => ({
  id: 'q-1',
  projectId: 'aurora',
  question: 'Quali penali?',
  askedAt: '2026-12-04T10:00:00.000Z',
  durationMs: 1000,
  answer: null,
  error: null,
  ...change,
})

afterEach(cleanup)

describe('what an answer consulted, under the answer', () => {
  it('shows nothing for an answer that came from the files alone', () => {
    const { container } = render(<Consulted record={record({})} />)
    expect(container.textContent).toBe('')
    cleanup()
    // Tools were there and none was used: nothing to say either.
    expect(render(<Consulted record={record({ consultations: [] })} />).container.textContent).toBe(
      '',
    )
  })

  it('sums up what each tool was asked and found, and lists every asking', () => {
    render(
      <Consulted
        record={record({
          consultations: [
            { tool: 'search_documents', asked: 'penali', found: 2, outcome: 'found' },
            { tool: 'search_documents', asked: 'collaudo', found: 0, outcome: 'nothing' },
            { tool: 'search_meetings', asked: 'firma', found: 1, outcome: 'found' },
            {
              tool: 'read_transcript',
              asked: '_octo/riunioni/kickoff',
              found: 1,
              outcome: 'found',
            },
          ],
        })}
      />,
    )

    expect(
      screen.getByText(
        'Consultato: documenti in Galley, 2 ricerche (2 passaggi) · riunioni in Brainy, 1 ricerca (1 riunione) · 1 trascrizione letta da Brainy',
      ),
    ).toBeTruthy()
    const asked = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(asked).toEqual([
      'Ricerca nei documenti «penali» · 2 risultati',
      'Ricerca nei documenti «collaudo» · nessun risultato',
      'Ricerca fra le riunioni «firma» · 1 risultato',
      'Trascrizione «_octo/riunioni/kickoff» · 1 risultato',
    ])
  })

  it('says when an asking failed, when the limit was reached and what was not linked', () => {
    render(
      <Consulted
        record={record({
          consultations: [
            { tool: 'search_documents', asked: 'penali', found: 0, outcome: 'failed' },
            { tool: 'search_documents', asked: '', found: 0, outcome: 'refused' },
          ],
          unlinked: ['brainy'],
        })}
      />,
    )

    expect(screen.getByText(text.failed(1))).toBeTruthy()
    expect(screen.getByText(/Raggiunto il tetto di \d+ consultazioni/)).toBeTruthy()
    expect(screen.getByText(text.unlinked('Brainy'))).toBeTruthy()
    // An asking that was refused is not counted among those made.
    expect(screen.getByText(/1 ricerca \(0 passaggi\)/)).toBeTruthy()
  })

  it('says what was not linked even when nothing was asked', () => {
    render(<Consulted record={record({ unlinked: ['galley'] })} />)
    expect(screen.getByText(text.unlinked('Galley'))).toBeTruthy()
  })
})
