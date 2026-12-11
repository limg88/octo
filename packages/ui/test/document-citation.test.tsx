// @vitest-environment jsdom
import type { CheckedCitation } from '@octo/domain'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CitationPanel } from '../src/CitationPanel.tsx'
import { messages } from '../src/messages.ts'

const text = messages.citation
afterEach(cleanup)

const verified: CheckedCitation = {
  kind: 'document',
  n: 1,
  document: 'Contratto Aurora',
  page: 4,
  quote: 'la penale è dello 0,5% per settimana',
  status: 'verified',
  modifiedAt: null,
  origin: { name: 'Galley', url: 'https://galley.example/d/42?p=4' },
}

describe('a citation of a document on the server', () => {
  it('names the document and its page and opens it where it is, never as a file', () => {
    const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
    const onOpen = vi.fn()
    render(
      <CitationPanel citations={[verified]} selected={1} onSelect={() => {}} onOpen={onOpen} />,
    )
    expect(screen.getByText(/Contratto Aurora, p\. 4/)).toBeTruthy()
    expect(screen.queryByText(text.path)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: text.openIn('Galley') }))
    expect(opened).toHaveBeenCalledWith(verified.origin?.url, '_blank', 'noopener')
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('says what kind of text a document of the project is, its title and its date', () => {
    const mail: CheckedCitation = {
      kind: 'document',
      n: 1,
      document: 'mail:posta/2026-12/penali.md',
      name: 'Penali di ritardo',
      quote: 'la penale è dello 0,5% per settimana',
      status: 'verified',
      modifiedAt: '2026-12-03T09:00:00.000Z',
    }
    render(<CitationPanel citations={[mail]} selected={1} onSelect={() => {}} onOpen={vi.fn()} />)
    expect(screen.getByText(/Posta · 3 dic 2026/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Penali di ritardo/ })).toBeTruthy()
    expect(screen.queryByText(/mail:posta/)).toBeNull()
    expect(screen.getByText('Frase riscontrata nel testo')).toBeTruthy()
    expect(screen.queryByRole('button', { name: text.open })).toBeNull()
  })

  it('opens the file of the project a document was read from, and invites to read its context', () => {
    const report: CheckedCitation = {
      kind: 'document',
      n: 1,
      document: 'riunione:2026-12-02',
      name: 'Avvio della fase due',
      quote: 'la penale è dello 0,5% per settimana',
      status: 'verified',
      modifiedAt: '2026-12-02T09:00:00.000Z',
      file: '_octo/riunioni/2026-12-02_avvio-fase-due/report.md',
    }
    const onOpen = vi.fn(async () => ({ ok: true as const, value: null }))
    render(<CitationPanel citations={[report]} selected={1} onSelect={() => {}} onOpen={onOpen} />)

    expect(screen.getByText(text.foundNote)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text.open }))
    expect(onOpen).toHaveBeenCalledWith(report.file, report.quote)
    // The file is where Octo keeps it, not a place the person knows: its path is not shown.
    expect(screen.queryByText(text.path)).toBeNull()
  })

  it('says a document that was not read, and offers nothing to open', () => {
    const unread: CheckedCitation = {
      ...verified,
      status: 'document_not_read',
      origin: undefined,
    }
    render(<CitationPanel citations={[unread]} selected={1} onSelect={() => {}} onOpen={vi.fn()} />)
    expect(screen.getByText('Documento non letto in questa risposta')).toBeTruthy()
    expect(screen.getByText(new RegExp(text.provenance.document))).toBeTruthy()
    expect(screen.queryByRole('button', { name: text.open })).toBeNull()
  })

  it('comes into view when a marker is picked while it is out of sight, and leads back to the marker', () => {
    const marker = document.createElement('button')
    document.body.append(marker)
    marker.focus()
    const shown = vi.fn()
    const view = render(
      <CitationPanel citations={[verified]} selected={1} onSelect={() => {}} onOpen={vi.fn()} />,
    )
    const panel = screen.getByRole('complementary')
    panel.getBoundingClientRect = () => ({ top: 1700 }) as DOMRect
    panel.scrollIntoView = shown
    expect(screen.queryByRole('button', { name: text.backToAnswer })).toBeNull()

    view.rerender(
      <CitationPanel
        citations={[verified]}
        selected={1}
        picked={1}
        onSelect={() => {}}
        onOpen={vi.fn()}
      />,
    )

    expect(shown).toHaveBeenCalledTimes(1)
    marker.blur()
    fireEvent.click(screen.getByRole('button', { name: text.backToAnswer }))
    expect(document.activeElement).toBe(marker)
    expect(screen.queryByRole('button', { name: text.backToAnswer })).toBeNull()
    marker.remove()
  })

  it('stays where it is when it is already in sight', () => {
    const shown = vi.fn()
    const view = render(
      <CitationPanel citations={[verified]} selected={1} onSelect={() => {}} onOpen={vi.fn()} />,
    )
    const panel = screen.getByRole('complementary')
    panel.getBoundingClientRect = () => ({ top: 80 }) as DOMRect
    panel.scrollIntoView = shown
    view.rerender(
      <CitationPanel
        citations={[verified]}
        selected={1}
        picked={1}
        onSelect={() => {}}
        onOpen={vi.fn()}
      />,
    )
    expect(shown).not.toHaveBeenCalled()
  })
})
