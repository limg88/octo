// @vitest-environment jsdom
import type { MeetingsSourceView } from '@octo/application'
import type { Project, SourceRun, StoredMeeting } from '@octo/domain'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi, Result } from '../src/api.ts'
import { MeetingsSection } from '../src/MeetingsSection.tsx'
import { dateTimeText, errorText, messages } from '../src/messages.ts'

const project: Project = { id: 'p-1', name: 'Aurora', folder: '/progetti/Aurora', addedAt: '' }
const ok = <T,>(value: T): Result<T> => ({ ok: true, value })
const run: SourceRun = { at: '2026-11-14T10:00:00.000Z', written: 2, unchanged: 5, error: null }
const empty: MeetingsSourceView = {
  config: null,
  targetFolder: '_octo/riunioni',
  state: { cursor: null, lastRun: null },
  readBy: null,
  readingBy: null,
}
const linked: MeetingsSourceView = {
  ...empty,
  config: {
    workspaceId: 'w',
    spaceId: 's',
    collectionId: 'c',
    archiveCollectionId: null,
    project: 'Aurora',
    since: '2026-11-10',
  },
  state: { cursor: run.at, lastRun: run },
}
const held: StoredMeeting = {
  id: 'm-1',
  title: 'Kickoff Aurora',
  started: '2026-11-10T09:00:00.000Z',
  minutes: 45,
  participants: [],
  folder: '_octo/riunioni/kickoff',
  revision: 'r1',
  transcriptId: null,
  editedAt: null,
}

type MeetingsApi = Pick<OctoApi, 'meetingsSource' | 'onSourcesChanged' | 'importedMeetings'>

function fakeApi(overrides: Partial<MeetingsApi> = {}) {
  const listeners = new Set<(projectId: string) => void>()
  const api: MeetingsApi = {
    meetingsSource: vi.fn(async () => ok(linked)),
    importedMeetings: vi.fn(async () => ok<StoredMeeting[]>([])),
    onSourcesChanged: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    ...overrides,
  }
  return {
    api: api as OctoApi,
    sourcesChanged: (projectId: string) => {
      for (const listener of listeners) listener(projectId)
    },
  }
}

const show = (api: OctoApi, open = true) =>
  render(<MeetingsSection api={api} project={project} open={open} onToggle={() => {}} />)

afterEach(cleanup)

describe('MeetingsSection', () => {
  it('says the meetings are not linked yet, and where they are linked from', async () => {
    const { api } = fakeApi({ meetingsSource: vi.fn(async () => ok(empty)) })
    show(api)
    expect(await screen.findByText(messages.meetingsNotConfigured)).toBeTruthy()
    expect(screen.getByText(messages.meetingsIntro)).toBeTruthy()
    // Nothing is linked or read from here: the server does it.
    expect(screen.queryByRole('button', { name: messages.readSavedSource })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('says when the server last read them and follows a new reading', async () => {
    const later: SourceRun = { ...run, at: '2026-11-15T10:00:00.000Z', written: 1, unchanged: 7 }
    const meetingsSource = vi
      .fn()
      .mockResolvedValueOnce(ok(linked))
      .mockResolvedValue(ok({ ...linked, state: { cursor: later.at, lastRun: later } }))
    const { api, sourcesChanged } = fakeApi({ meetingsSource })
    show(api)
    expect(
      await screen.findByText(messages.meetingsLastRun(dateTimeText(run.at), 2, 5)),
    ).toBeTruthy()
    act(() => sourcesChanged('altro'))
    act(() => sourcesChanged(project.id))
    expect(
      await screen.findByText(messages.meetingsLastRun(dateTimeText(later.at), 1, 7)),
    ).toBeTruthy()
    expect(meetingsSource).toHaveBeenCalledTimes(2)
  })

  it('says meetings never read, a reading that failed and what it could not load', async () => {
    const never = { ...linked, state: { cursor: null, lastRun: null } }
    const first = fakeApi({ meetingsSource: vi.fn(async () => ok(never)) })
    show(first.api)
    expect(await screen.findByText(messages.meetingsNever)).toBeTruthy()
    cleanup()

    const failed = { ...run, error: 'feed_credential_refused' as const }
    const second = fakeApi({
      meetingsSource: vi.fn(async () =>
        ok({ ...linked, state: { cursor: null, lastRun: failed } }),
      ),
    })
    show(second.api)
    expect(await screen.findByText(errorText('feed_credential_refused'))).toBeTruthy()
    cleanup()

    const third = fakeApi({
      meetingsSource: vi.fn(async () => ({ ok: false as const, code: 'unexpected' as const })),
    })
    show(third.api)
    expect(await screen.findByText(errorText('unexpected'))).toBeTruthy()
  })

  it('lists the meetings the project holds, and says where a wrong one is put right', async () => {
    const { api } = fakeApi({ importedMeetings: vi.fn(async () => ok([held])) })
    show(api)
    expect(await screen.findByText(/«Kickoff Aurora»/)).toBeTruthy()
    expect(screen.getByText(messages.meetingsHeld.intro)).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    cleanup()

    // Closed, the section shows its state only.
    show(api, false)
    await waitFor(() => expect(screen.getByText(/Ultima lettura/)).toBeTruthy())
    expect(screen.queryByText(/«Kickoff Aurora»/)).toBeNull()
  })
})
