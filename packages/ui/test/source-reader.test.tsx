// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { messages } from '../src/messages.ts'
import { SourceReader } from '../src/SourceReader.tsx'

afterEach(cleanup)

const TEXT = '# Stato\n\nLa consegna del modulo ordini è fissata al 12 dicembre 2026.\n'
const source = { projectId: 'aurora', path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }
const ok = <T,>(value: T) => ({ ok: true as const, value })

function apiOf(current: number | null) {
  return {
    readEvidence: vi.fn(async () => ok('# Stato\n\nConsegna rinviata.\n')),
    openEvidence: vi.fn(async () => ok(null)),
    sourceAt: vi.fn(async (_project: string, _path: string, revision: number) =>
      ok({ text: TEXT, revision, current }),
    ),
  }
}

describe('a source read at the revision a citation was checked at', () => {
  it('shows the text of that revision, and says the file has changed since', async () => {
    const api = apiOf(3)
    render(<SourceReader api={api} source={{ ...source, revision: 1 }} onClose={() => undefined} />)

    expect(await screen.findByText(messages.reader.superseded(1, 3))).toBeTruthy()
    expect(screen.getByText(/fissata al 12 dicembre 2026/)).toBeTruthy()
    expect(api.sourceAt).toHaveBeenCalledWith('aurora', 'wiki/stato.md', 1)
    expect(api.readEvidence).not.toHaveBeenCalled()
  })

  it('says nothing more when the file is still at that revision', async () => {
    render(
      <SourceReader api={apiOf(1)} source={{ ...source, revision: 1 }} onClose={() => undefined} />,
    )

    expect(await screen.findByText(/fissata al 12 dicembre 2026/)).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('reads the file as it is now where the sources have no revisions', async () => {
    const { sourceAt: _none, ...local } = apiOf(null)
    render(
      <SourceReader api={local} source={{ ...source, revision: 1 }} onClose={() => undefined} />,
    )

    expect(await screen.findByText('Consegna rinviata.')).toBeTruthy()
    expect(local.readEvidence).toHaveBeenCalledWith('aurora', 'wiki/stato.md')
  })

  it('says so when the revision cannot be read', async () => {
    const api = {
      ...apiOf(1),
      sourceAt: vi.fn(async () => ({ ok: false as const, code: 'access_denied' as const })),
    }
    render(<SourceReader api={api} source={{ ...source, revision: 1 }} onClose={() => undefined} />)

    expect(await screen.findByText(messages.reader.unreadable)).toBeTruthy()
  })
})

describe('the original of a source, asked from its reader', () => {
  it('says so when there is none to give, instead of doing nothing', async () => {
    const api = {
      ...apiOf(1),
      openEvidence: vi.fn(async () => ({
        ok: false as const,
        code: 'evidence_not_found' as const,
      })),
    }
    render(<SourceReader api={api} source={{ ...source, revision: 1 }} onClose={() => undefined} />)
    await screen.findByText(/fissata al 12 dicembre 2026/)

    fireEvent.click(screen.getByRole('button', { name: messages.reader.openWithSystem }))

    expect((await screen.findByRole('alert')).textContent).toBe(messages.reader.noOriginal)
    expect(api.openEvidence).toHaveBeenCalledWith('aurora', 'wiki/stato.md')
  })
})
