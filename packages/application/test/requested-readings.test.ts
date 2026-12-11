import { DomainError, type Identity } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createRequestedReadings,
  type ModelRequest,
  type ModelRequestState,
  type ModelRequests,
  type ReadingRequest,
} from '../src/index.ts'

const PAOLA: Identity = {
  id: 'u-1',
  name: 'Paola Verdi',
  username: 'pm',
  email: 'pm@example.test',
  tenant: 't',
}
const DARIO: Identity = { ...PAOLA, id: 'u-2', name: 'Dario Conti' }

function memoryRequests(): ModelRequests & { all: Map<string, ModelRequestState> } {
  const all = new Map<string, ModelRequestState>()
  return {
    all,
    queue: async (request) => {
      all.set(request.id, { request, status: 'queued', result: null, error: null })
    },
    find: async (projectId, id) => {
      const found = all.get(id)
      return found?.request.projectId === projectId ? found : null
    },
    running: async (_projectId, id) => {
      const found = all.get(id)
      if (found?.status !== 'queued') return false
      found.status = 'running'
      return true
    },
    finish: async (_projectId, id, outcome) => {
      const found = all.get(id)
      if (!found) return
      found.status = 'done'
      if ('result' in outcome) found.result = outcome.result
      else found.error = outcome.error
    },
    interrupted: async () =>
      [...all.values()].filter((one) => one.status === 'running').map((one) => one.request),
    waiting: async () => false,
    forget: async () => [],
    pending: async (projectId, kind) =>
      [...all.values()].find(
        (one) =>
          one.status !== 'done' && one.request.projectId === projectId && one.request.kind === kind,
      )?.request ?? null,
  }
}

function setup(sending: () => Promise<void> = async () => undefined) {
  const requests = memoryRequests()
  const sent: Array<{ questionId: string; kind?: string }> = []
  let next = 0
  const readings = createRequestedReadings({
    requests,
    queue: {
      send: async (run) => {
        await sending()
        sent.push(run)
      },
    },
    clock: { now: () => new Date('2026-12-11T10:00:00.000Z') },
    ids: { next: () => `r-${++next}` },
  })
  return { readings, requests, sent }
}

describe('a reading asked from a page of a shared project', () => {
  it('waits in line, is run as who asked, and keeps what it read', async () => {
    const { readings, sent } = setup()
    const { id } = await readings.ask('aurora', PAOLA, 'owner', { kind: 'feed', feed: 'jira' })
    expect(sent).toEqual([{ projectId: 'aurora', questionId: id, kind: 'reading' }])
    expect(await readings.state('aurora', id)).toEqual({
      status: 'queued',
      result: null,
      error: null,
      by: 'Paola Verdi',
    })

    const seen: Array<{ person: string; asked: ReadingRequest; during: string }> = []
    await readings.run({ projectId: 'aurora', questionId: id }, async (request, asked) => {
      seen.push({
        person: request.person.name,
        asked,
        during: (await readings.state('aurora', id)).status,
      })
      return { written: 3 }
    })
    expect(seen).toEqual([
      { person: 'Paola Verdi', asked: { kind: 'feed', feed: 'jira' }, during: 'running' },
    ])
    expect(await readings.state('aurora', id)).toMatchObject({
      status: 'done',
      result: { written: 3 },
      error: null,
    })
    // Taken once: a second worker that finds it does nothing.
    await readings.run({ projectId: 'aurora', questionId: id }, async () => {
      throw new Error('run twice')
    })
  })

  it('joins who asks the same reading to the one that waits or runs, and only that one', async () => {
    const { readings, sent } = setup()
    const first = await readings.ask('aurora', PAOLA, 'owner', { kind: 'snapshot' })
    const same = await readings.ask('aurora', DARIO, 'delegate', { kind: 'snapshot' })
    expect(same).toEqual(first)
    expect(sent).toHaveLength(1)
    // Who waits is told whose reading it is.
    expect(await readings.reading('aurora', ['refresh', 'snapshot'])).toEqual({ by: 'Paola Verdi' })
    expect(await readings.reading('aurora', ['feeding'])).toBeNull()
    // Another project, another feed, another period: readings of their own.
    const others = [
      await readings.ask('borea', PAOLA, 'owner', { kind: 'snapshot' }),
      await readings.ask('aurora', PAOLA, 'owner', { kind: 'feed', feed: 'jira' }),
      await readings.ask('aurora', PAOLA, 'owner', { kind: 'feed', feed: 'ado' }),
      await readings.ask('aurora', PAOLA, 'owner', {
        kind: 'hours',
        period: { from: '2026-12-01', to: '2026-12-11' },
      }),
      await readings.ask('aurora', PAOLA, 'owner', {
        kind: 'hours',
        period: { from: '2026-11-01', to: '2026-11-30' },
      }),
    ]
    expect(new Set([first.id, ...others.map((one) => one.id)]).size).toBe(6)
    // Once it is over, the next one asked is a new reading.
    await readings.run({ projectId: 'aurora', questionId: first.id }, async () => null)
    expect((await readings.ask('aurora', DARIO, 'delegate', { kind: 'snapshot' })).id).not.toBe(
      first.id,
    )
  })

  it('closes with its code a reading that was refused, and tells one that broke', async () => {
    const reported: unknown[] = []
    const requests = memoryRequests()
    const readings = createRequestedReadings({
      requests,
      queue: { send: async () => undefined },
      clock: { now: () => new Date() },
      ids: { next: () => `r-${requests.all.size + 1}` },
      report: (error) => reported.push(error),
    })
    const refused = await readings.ask('aurora', PAOLA, 'owner', { kind: 'snapshot' })
    await readings.run({ projectId: 'aurora', questionId: refused.id }, async () => {
      throw new DomainError('source_not_configured')
    })
    expect(await readings.state('aurora', refused.id)).toMatchObject({
      status: 'done',
      error: 'source_not_configured',
    })
    const broken = await readings.ask('aurora', PAOLA, 'owner', { kind: 'snapshot' })
    await readings.run({ projectId: 'aurora', questionId: broken.id }, async () => {
      throw new Error('the disk is full')
    })
    expect(await readings.state('aurora', broken.id)).toMatchObject({ error: 'feed_failed' })
    expect(reported).toHaveLength(1)
  })

  it('leaves nothing waiting when it could not be put in line, and closes what a worker left', async () => {
    const { readings, requests } = setup(async () => {
      throw new Error('no line')
    })
    await expect(readings.ask('aurora', PAOLA, 'owner', { kind: 'feeding' })).rejects.toThrow(
      'no line',
    )
    expect([...requests.all.values()].map((one) => [one.status, one.error])).toEqual([
      ['done', 'feed_failed'],
    ])

    const { readings: other } = setup()
    const { id } = await other.ask('aurora', PAOLA, 'owner', { kind: 'feeding' })
    let stopped: () => void = () => undefined
    const running = other.run(
      { projectId: 'aurora', questionId: id },
      () => new Promise((resolve) => (stopped = () => resolve(null))),
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(await other.recover()).toBe(1)
    expect(await other.state('aurora', id)).toMatchObject({ status: 'done', error: 'feed_failed' })
    stopped()
    await running
    await expect(other.state('aurora', 'manca')).rejects.toMatchObject({
      code: 'question_not_found',
    })
  })
})
