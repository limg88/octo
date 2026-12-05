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
} as unknown as OctoApi

const shared = (role: string) => ({ ...aurora, shared: true, role }) as typeof aurora
const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent)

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

  it('moves along the parts with the arrow keys', () => {
    render(<ServerSettings api={api} project={shared('member')} at={null} onAt={vi.fn()} />)
    fireEvent.keyDown(screen.getByRole('tab', { name: parts.sources }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: parts.tickets }).getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: parts.tickets }))
  })
})
