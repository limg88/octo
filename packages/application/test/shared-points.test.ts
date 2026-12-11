import {
  type Author,
  type ConflictError,
  type HistoryEntry,
  isConflictError,
  type OpenPoint,
  type Versioned,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createSharedPoints, type SharedRecords } from '../src/index.ts'

const PAOLA: Author = { id: 'u-paola', name: 'Paola Verdi' }
const MARCO: Author = { id: 'u-marco', name: 'Marco Neri' }

function setup() {
  const now = new Map<string, Versioned<unknown>>()
  /** The closing of the day is a record of another kind, kept apart from the points. */
  const closing = new Map<string, Versioned<unknown>>()
  const of = (kind: string) => (kind === 'day_closing' ? closing : now)
  const history: HistoryEntry<unknown>[] = []
  const written: Array<{ path: string; text: string }> = []
  /** A writing by somebody else that lands between the reading and the writing of a use case. */
  let between: (() => void) | null = null
  const records: SharedRecords = {
    list: async (_projectId, kind) => [...of(kind).values()],
    write: async (_projectId, kind, record, by) => {
      between?.()
      between = null
      const stored = of(kind).get(record.id)
      if ((stored?.version ?? 0) !== record.expected) return null
      const next: Versioned<unknown> = {
        id: record.id,
        value: record.value,
        version: record.expected + 1,
        author: by.author,
        at: by.at.toISOString(),
      }
      of(kind).set(record.id, next)
      history.push({ ...next, how: by.how, over: by.over })
      return next
    },
    remove: async (_projectId, kind, { id, expected }) =>
      of(kind).get(id)?.version === expected && of(kind).delete(id),
    note: async (_projectId, _kind, entry, by) => {
      history.push({
        ...entry,
        author: by.author,
        at: by.at.toISOString(),
        how: by.how,
        over: by.over,
      })
    },
    history: async (_projectId, _kind, id) => history.filter((entry) => entry.id === id),
  }
  const points = createSharedPoints({
    records,
    projection: { write: async (_projectId, path, text) => void written.push({ path, text }) },
    clock: { now: () => new Date('2026-11-21T09:00:00Z') },
  })
  return {
    points,
    written,
    now,
    race: (writing: () => void) => {
      between = writing
    },
  }
}

const conflictOf = (
  promise: Promise<unknown>,
): Promise<ConflictError<OpenPoint>['conflict'] | string> =>
  promise.then(
    () => 'no conflict',
    (error: unknown) => (isConflictError(error) ? (error.conflict as never) : String(error)),
  )

describe('the open points several people write', () => {
  it('opens a point at version 1 and writes the points as a text of the project', async () => {
    const { points, written } = setup()

    const view = await points.add('aurora', PAOLA, { title: 'Chiedere le credenziali' })

    const [point] = view.register.points
    expect(point).toMatchObject({ title: 'Chiedere le credenziali', state: 'open', origin: 'pm' })
    expect(view.versions).toEqual({ [point?.id ?? '']: 1 })
    expect(written.at(-1)?.path).toBe('_octo/progetto/open-point.md')
    expect(written.at(-1)?.text).toContain('Chiedere le credenziali')
  })

  it('refuses a point with no title, and leaves alone one already opened from the same signal', async () => {
    const { points } = setup()
    const signal = { key: 'ore:2026-10', kind: 'hours' as const }

    await expect(points.add('aurora', PAOLA, { title: '  ' })).rejects.toThrow('open_point_invalid')
    await points.add('aurora', PAOLA, { title: 'Ore di ottobre', signal })
    await expect(points.add('aurora', MARCO, { title: 'Ore di ottobre', signal })).rejects.toThrow(
      'open_point_invalid',
    )
  })

  it('writes a change made on the version read, and gives the next version', async () => {
    const { points } = setup()
    const opened = await points.add('aurora', PAOLA, { title: 'Punto' })
    const id = opened.register.points[0]?.id ?? ''

    const view = await points.update('aurora', MARCO, id, { owner: 'Rossi' }, 1)

    expect(view.register.points[0]?.owner).toBe('Rossi')
    expect(view.versions[id]).toBe(2)
  })

  it('writes nothing for who changes a point somebody changed meanwhile: both versions come back', async () => {
    const { points } = setup()
    const opened = await points.add('aurora', PAOLA, { title: 'Punto' })
    const id = opened.register.points[0]?.id ?? ''
    await points.update('aurora', PAOLA, id, { title: 'Punto, di Paola' }, 1)

    const conflict = await conflictOf(points.update('aurora', MARCO, id, { state: 'resolved' }, 1))

    expect(conflict).toMatchObject({
      id,
      theirs: { version: 2, author: PAOLA, value: { title: 'Punto, di Paola', state: 'open' } },
      mine: { title: 'Punto, di Paola', state: 'resolved' },
    })
    expect((await points.view('aurora')).register.points[0]?.state).toBe('open')
  })

  it('keeps who chose which version: mine is written over theirs, theirs only noted', async () => {
    const { points } = setup()
    const opened = await points.add('aurora', PAOLA, { title: 'Punto' })
    const id = opened.register.points[0]?.id ?? ''
    await points.update('aurora', PAOLA, id, { title: 'Punto, di Paola' }, 1)

    await points.update('aurora', MARCO, id, { state: 'resolved' }, 2, true)
    await points.keepTheirs('aurora', PAOLA, id, 3)

    const history = await points.history('aurora', id)
    expect(
      history.map((entry) => [
        entry.version,
        entry.author.name,
        entry.how,
        entry.over?.name ?? null,
      ]),
    ).toEqual([
      [1, 'Paola Verdi', 'written', null],
      [2, 'Paola Verdi', 'written', null],
      [3, 'Marco Neri', 'chose_mine', 'Paola Verdi'],
      [3, 'Paola Verdi', 'chose_theirs', 'Marco Neri'],
    ])
    expect((await points.view('aurora')).versions[id]).toBe(3)
  })

  it('asks again who keeps a version that is no longer the one in the store', async () => {
    const { points } = setup()
    const opened = await points.add('aurora', PAOLA, { title: 'Punto' })
    const id = opened.register.points[0]?.id ?? ''
    await points.update('aurora', MARCO, id, { owner: 'Rossi' }, 1)

    const conflict = await conflictOf(points.keepTheirs('aurora', PAOLA, id, 1))

    expect(conflict).toMatchObject({ theirs: { version: 2, author: MARCO } })
  })

  it('gives a conflict also when the other writing lands between its reading and its writing', async () => {
    const { points, now, race } = setup()
    const opened = await points.add('aurora', PAOLA, { title: 'Punto' })
    const id = opened.register.points[0]?.id ?? ''
    race(() => {
      const stored = now.get(id) as Versioned<OpenPoint>
      now.set(id, {
        ...stored,
        version: 2,
        author: MARCO,
        value: { ...stored.value, owner: 'Rossi' },
      })
    })

    const conflict = await conflictOf(points.update('aurora', PAOLA, id, { title: 'Mio' }, 1))

    expect(conflict).toMatchObject({
      theirs: { version: 2, author: MARCO },
      mine: { title: 'Mio' },
    })
  })

  it('does not know a point that is not there', async () => {
    const { points } = setup()

    await expect(points.update('aurora', PAOLA, 'mai', { title: 'x' }, 1)).rejects.toThrow(
      'open_point_invalid',
    )
    await expect(points.keepTheirs('aurora', PAOLA, 'mai', 1)).rejects.toThrow('open_point_invalid')
  })

  it('keeps what a closing of the day worked out point by point, and leaves what somebody changed meanwhile', async () => {
    const { points, race, now } = setup()
    await points.add('aurora', PAOLA, { title: 'Chiuso in riunione' })
    await points.add('aurora', PAOLA, { title: 'Cambiato da Marco' })
    await points.add('aurora', PAOLA, { title: 'Non toccato' })
    const read = await points.view('aurora')
    const [first, second, third] = read.register.points as [OpenPoint, OpenPoint, OpenPoint]
    // What the closing worked out: a point closed, one noted, one new; a meeting read.
    const next = {
      ...read.register,
      points: [
        {
          ...first,
          state: 'resolved' as const,
          closedOn: '2026-11-21',
          closedBy: 'claude' as const,
        },
        { ...second, owner: 'Rossi' },
        // A question about a meeting not recorded is shown, never kept.
        {
          ...third,
          check: { day: '2026-11-21', why: 'not_recorded' as const, text: '', meeting: 'SAL' },
        },
        { ...third, id: 'nuovo', title: 'Aperto in riunione', origin: 'claude' as const },
      ],
      readMeetings: ['riunione-1'],
      readMails: ['mail-1'],
      closedDay: '2026-11-21',
    }
    // Marco writes the second point while the meetings are read.
    race(() => {
      const stored = now.get(second.id) as Versioned<OpenPoint>
      now.set(second.id, { ...stored, value: { ...stored.value, owner: 'Bianchi' }, version: 2 })
    })

    const done = await points.close('aurora', MARCO, read, next)

    expect(done.untouched).toBe(1)
    const after = done.view.register
    expect(after.points.map((point) => [point.title, point.state, point.owner])).toEqual([
      ['Chiuso in riunione', 'resolved', first.owner],
      ['Cambiato da Marco', 'open', 'Bianchi'],
      ['Non toccato', 'open', third.owner],
      ['Aperto in riunione', 'open', third.owner],
    ])
    expect(after.points[2]?.check).toBeNull()
    expect(done.view.versions[third.id]).toBe(1)
    expect(after.readMeetings).toEqual(['riunione-1'])
    // The mail of colleagues already read is kept too: it is not read a second time.
    expect(after.readMails).toEqual(['mail-1'])
    expect(done.view.closing).toBe(1)
    // The same closing kept again writes nothing more.
    const again = await points.close('aurora', MARCO, done.view, done.view.register)
    expect(again).toMatchObject({
      untouched: 0,
      view: { closing: 1, versions: done.view.versions },
    })
  })

  it('takes the answer to what a point waits for, also for a question that was never written', async () => {
    const { points } = setup()
    const opened = await points.add('aurora', PAOLA, { title: 'Da chiudere' })
    const id = opened.register.points[0]?.id ?? ''
    const check = { day: '2026-11-21', why: 'not_recorded' as const, text: '', meeting: 'SAL' }

    await expect(
      points.confirm('aurora', PAOLA, id, { resolved: true, check: null }, 1),
    ).rejects.toThrow('open_point_invalid')
    const stays = await points.confirm('aurora', PAOLA, id, { resolved: false, check }, 1)
    expect(stays.register.points[0]).toMatchObject({ state: 'open', check: null })
    expect(stays.register.points[0]?.history.at(-1)?.text).toContain('SAL')
    // The point moved on: an answer given on what was read before is not written.
    expect(
      await conflictOf(points.confirm('aurora', MARCO, id, { resolved: true, check }, 1)),
    ).toMatchObject({ id })
    const closed = await points.confirm('aurora', MARCO, id, { resolved: true, check }, 2)
    expect(closed.register.points[0]).toMatchObject({ state: 'resolved', closedBy: 'pm' })
  })
})
