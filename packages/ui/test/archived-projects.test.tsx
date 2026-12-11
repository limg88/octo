// @vitest-environment jsdom

import type { Project } from '@octo/domain'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'
import { messages } from '../src/messages.ts'
import { ManageSharedProjectsDialog } from '../src/ProjectDialogs.tsx'

const text = messages.manageShared
afterEach(cleanup)

const shared = (id: string, name: string, role: Project['role'] = 'owner'): Project => ({
  id,
  name,
  folder: '',
  addedAt: '',
  shared: true,
  role,
})

describe('the projects a person archives on the server', () => {
  it('archives one of theirs after asking, and brings an archived one back', () => {
    const onArchive = vi.fn()
    const onRestore = vi.fn()
    render(
      <ManageSharedProjectsDialog
        projects={[shared('aurora', 'Aurora'), shared('borea', 'Borea', 'delegate')]}
        archived={[shared('cirro', 'Cirro')]}
        error={null}
        onClose={() => {}}
        onArchive={onArchive}
        onRestore={onRestore}
      />,
    )

    // Only the owner archives: the project held by delegation has no button.
    expect(screen.queryByRole('button', { name: text.archiveOf('Borea') })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: text.archiveOf('Aurora') }))
    fireEvent.click(screen.getByRole('button', { name: text.confirm }))
    expect(onArchive).toHaveBeenCalledWith(shared('aurora', 'Aurora'))

    fireEvent.click(screen.getByRole('button', { name: text.restoreOf('Cirro') }))
    expect(onRestore).toHaveBeenCalledWith(shared('cirro', 'Cirro'))
  })

  it('leaves the archived out of the list, gives them apart, and archives on the server', async () => {
    const asked: string[] = []
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${String(address)}`)
      const projects = [
        { id: 'aurora', name: 'Aurora', codes: [], role: 'owner' },
        { id: 'cirro', name: 'Cirro', codes: [], role: 'owner', archived: true },
      ]
      const body = String(address).endsWith('/restore')
        ? { id: 'cirro', name: 'Cirro', codes: [], role: 'owner' }
        : String(address).endsWith('/archive')
          ? { ...projects[0], archived: true }
          : projects
      return new Response(JSON.stringify(body), { status: 200 })
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })

    expect(await api.listProjects()).toEqual({ ok: true, value: [shared('aurora', 'Aurora')] })
    expect(await api.archivedProjects?.()).toEqual({ ok: true, value: [shared('cirro', 'Cirro')] })
    expect(await api.removeProject('aurora')).toEqual({ ok: true, value: null })
    expect(await api.restoreProject('cirro')).toEqual({ ok: true, value: shared('cirro', 'Cirro') })
    expect(asked.slice(2)).toEqual([
      'POST /api/projects/aurora/archive',
      'POST /api/projects/cirro/restore',
    ])
  })
})

describe('all the projects of the server on one page', () => {
  it('is asked of the server in one call', async () => {
    const asked: string[] = []
    const fetch = async (address: string | URL | Request) => {
      asked.push(String(address))
      return new Response(JSON.stringify([]), { status: 200 })
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })

    expect(await api.todayOverview()).toEqual({ ok: true, value: [] })
    expect(asked).toEqual(['/api/today/overview'])
  })
})

describe('the model of the server, as a page asks it', () => {
  it('is asked of the server', async () => {
    const asked: string[] = []
    const status = { available: true, version: 'modello-standard', computes: true }
    const fetch = async (address: string | URL | Request) => {
      asked.push(String(address))
      return new Response(JSON.stringify(status), { status: 200 })
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch })

    expect(await api.agentStatus()).toEqual({ ok: true, value: status })
    expect(asked).toEqual(['/api/agent'])
  })
})
