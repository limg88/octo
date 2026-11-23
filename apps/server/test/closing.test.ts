import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { MeetingReader, TodayJudge, TrackerAdvisor } from '@octo/application'
import type { Identity } from '@octo/domain'
import { createFsRunViews } from '@octo/infrastructure'
import { createPgUsageRegister } from '@octo/persistence'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createTestDatabase,
  seedProject,
  type TestDatabase,
} from '../../../packages/persistence/test/support/test-database.ts'
import type { SharedAdvice } from '../src/advice.ts'
import { sectionsOf, sharedAdviceOf } from '../src/asking.ts'
import { projectFolderOf } from '../src/today.ts'

const AURORA = { id: 'aurora', name: 'Aurora', codes: ['AUR-1'] }
const PAOLA: Identity = {
  id: 'u-paola',
  name: 'Paola Verdi',
  username: 'pm@example.test',
  email: 'pm@example.test',
  tenant: 't-1',
}
const LUCIA: Identity = {
  ...PAOLA,
  id: 'u-lucia',
  name: 'Lucia Bruno',
  email: 'lucia@example.test',
}
const BUDGET = { monthlyCapUsd: 5, reservationUsd: 0.4 }
const MEETING = '_octo/riunioni/sal-di-ieri'
const REPORT = `${MEETING}/report.md`
const SAID = 'Luca conferma che l’ambiente di collaudo è pronto da stamattina.'
const ASKED = 'Marta chiede a Paola di mandare il piano di rilascio entro venerdì.'
const NO_TOKENS = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 }

describe('the closing of the day of a shared project, asked in line', () => {
  let database: TestDatabase
  let dataFolder: string
  let advice: SharedAdvice
  let shown: ReturnType<typeof sectionsOf>
  const inLine: Array<{ projectId: string; questionId: string }> = []
  const judge = {} as TodayJudge
  const advisor = {} as TrackerAdvisor
  /** Stands in for Claude: what it was given, and what it says of each point. */
  const given: Array<{ folder: string; points: string[]; meetings: number }> = []
  let between: (() => Promise<unknown>) | null = null
  /** What the line does when it is sent a run; null: it takes it. */
  let sending: (() => Promise<void>) | null = null
  const reader: Pick<MeetingReader, 'closing'> = {
    async closing(request) {
      given.push({
        folder: request.projectFolder,
        points: request.points.map((point) => point.title),
        meetings: request.meetings.length,
      })
      await between?.()
      request.onUsage?.({ ...NO_TOKENS, costUsd: 0.05 })
      const idOf = (title: string) => request.points.find((one) => one.title === title)?.id ?? ''
      return {
        verdicts: [
          {
            id: idOf('Ambiente di collaudo'),
            outcome: 'resolved',
            said: '',
            path: REPORT,
            quote: SAID,
          },
          {
            id: idOf('Contratto'),
            outcome: 'resolved',
            said: 'Firmato',
            path: REPORT,
            quote: 'mai detto',
          },
          { id: idOf('Licenze'), outcome: 'resolved', said: '', path: REPORT, quote: SAID },
        ],
        points: [
          {
            title: 'Mandare il piano di rilascio',
            owner: 'Paola',
            due: null,
            path: REPORT,
            quote: ASKED,
          },
          { title: 'Inventato', owner: '', due: null, path: 'wiki/stato.md', quote: 'niente' },
        ],
      }
    },
  }
  const run = () =>
    advice.run(inLine.shift() as never, {
      advisor,
      judge,
      reader,
      views: createFsRunViews(join(dataFolder, 'viste')),
    })
  const titles = async (state: string) =>
    (await shown.points.view('aurora')).register.points
      .filter((point) => point.state === state)
      .map((point) => point.title)
      .sort()

  beforeAll(async () => {
    dataFolder = await mkdtemp(join(tmpdir(), 'octo-closing-'))
    database = await createTestDatabase()
    await seedProject(database.db, { ...AURORA, owners: [PAOLA.email, LUCIA.email] })
    // A meeting of yesterday, as a computer with Verbale shared it with the project.
    const folder = join(projectFolderOf(dataFolder, 'aurora'), MEETING)
    await mkdir(folder, { recursive: true })
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    await writeFile(
      join(folder, '_meta.md'),
      `---\ntipo: "riunione"\nid: "sal-1"\ntitolo: "SAL di ieri"\ndata: "${yesterday}"\ndurata-minuti: "30"\npartecipanti: "Luca, Marta"\n---\n`,
    )
    await writeFile(join(folder, 'report.md'), `# SAL\n\n${SAID}\n\n${ASKED}\n`)
    shown = sectionsOf(database.db, dataFolder)
    advice = sharedAdviceOf(
      database.db,
      dataFolder,
      BUDGET,
      {
        send: async (job) => {
          await sending?.()
          inLine.push(job)
        },
      },
      shown.sections,
      shown.sectionsWith,
    )
    for (const title of ['Ambiente di collaudo', 'Contratto', 'Licenze']) {
      await shown.points.add('aurora', PAOLA, { title })
    }
  })

  afterAll(async () => {
    await database.drop()
    await rm(dataFolder, { recursive: true, force: true })
  })

  it('counts the recorded meetings that wait, and reads none by itself', async () => {
    const page = await shown.sections(PAOLA, AURORA).today()

    expect(page.closing.unread).toBe(1)
    expect(given).toEqual([])
    // Opening the page wrote nothing of what is of everybody.
    expect((await shown.points.view('aurora')).closing).toBe(0)
  })

  it('reads the meetings in line, one closing at a time, and writes its outcome point by point', async () => {
    const asked = await advice.ask('aurora', LUCIA, 'owner', { kind: 'today.close', input: null })
    await expect(
      advice.ask('aurora', PAOLA, 'owner', { kind: 'today.close', input: null }),
    ).rejects.toThrow('source_busy')
    // While Claude reads, Paola changes a point Claude will say closed: her word stays.
    const licences = (await shown.points.view('aurora')).register.points.find(
      (point) => point.title === 'Licenze',
    )
    between = () => shown.points.update('aurora', PAOLA, licences?.id ?? '', { owner: 'Rossi' }, 1)

    await run()

    expect(await advice.state('aurora', LUCIA.id, asked.id)).toEqual({
      status: 'done',
      result: { untouched: 1 },
      error: null,
    })
    // Claude read a view of the folder, the open points and the meeting that waited.
    expect(given[0]?.folder).not.toBe(projectFolderOf(dataFolder, 'aurora'))
    expect(given[0]).toMatchObject({ meetings: 1 })
    expect(given[0]?.points.sort()).toEqual(['Ambiente di collaudo', 'Contratto', 'Licenze'])
    // Closed on words found in the report; left open with a question where they were not found;
    // left as Paola wrote it; opened only what the meeting really says.
    expect(await titles('resolved')).toEqual(['Ambiente di collaudo'])
    expect(await titles('open')).toEqual(['Contratto', 'Licenze', 'Mandare il piano di rilascio'])
    const view = await shown.points.view('aurora')
    const byTitle = (title: string) => view.register.points.find((point) => point.title === title)
    expect(byTitle('Ambiente di collaudo')).toMatchObject({ closedBy: 'claude' })
    expect(byTitle('Contratto')?.check).toMatchObject({ why: 'unverified' })
    expect(byTitle('Licenze')).toMatchObject({ owner: 'Rossi', state: 'open' })
    // The history says who asked for the closing; the meeting is read for everybody.
    const history = await shown.points.history('aurora', byTitle('Ambiente di collaudo')?.id ?? '')
    expect(history.at(-1)?.author).toMatchObject({ id: LUCIA.id })
    expect(view.register.readMeetings).toEqual(['sal-1'])
    expect((await shown.sections(PAOLA, AURORA).today()).closing.unread).toBe(0)
    expect(await createPgUsageRegister(database.db).spent(LUCIA.id, new Date())).toBeCloseTo(0.05)
  })

  it('is not held back for ever by a closing that was lost, or one that never got in line', async () => {
    const ask = () => advice.ask('aurora', PAOLA, 'owner', { kind: 'today.close', input: null })
    // The line refuses the request: it is closed at once, and the next one is taken.
    sending = async () => {
      throw new Error('the line is down')
    }
    await expect(ask()).rejects.toThrow('the line is down')
    sending = null
    expect(await createPgUsageRegister(database.db).spent(PAOLA.id, new Date())).toBe(0)
    const lost = await ask()
    inLine.length = 0
    await expect(ask()).rejects.toThrow('source_busy')
    // Asked long ago and never ended: its run was lost, and it no longer counts.
    await database.db
      .updateTable('model_request')
      .set({ asked_at: new Date(Date.now() - 31 * 60 * 1000) })
      .where('id', '=', lost.id)
      .execute()
    await ask()
    await run()
    // The lost one was closed with a failure, and what was set aside for it given back.
    expect(await advice.state('aurora', PAOLA.id, lost.id)).toMatchObject({
      status: 'done',
      error: 'agent_failed',
    })
    expect(await createPgUsageRegister(database.db).spent(PAOLA.id, new Date())).toBe(0)
    // Its run, delivered late or twice, is not run: closed as lost, it stays so and costs nothing.
    inLine.push({ projectId: 'aurora', questionId: lost.id })
    await run()
    expect(await advice.state('aurora', PAOLA.id, lost.id)).toMatchObject({ error: 'agent_failed' })
    // One that is running holds the next back however long ago it was asked.
    const running = await ask()
    await database.db
      .updateTable('model_request')
      .set({ status: 'running', asked_at: new Date(Date.now() - 31 * 60 * 1000) })
      .where('id', '=', running.id)
      .execute()
    await expect(ask()).rejects.toThrow('source_busy')
    inLine.length = 0
    // A worker that starts again closes it: nobody knows how far it went, so it is counted.
    expect(await advice.recover()).toBe(1)
  })

  it('asks Claude nothing when no meeting waits, and tells when nobody can read them', async () => {
    between = null
    const spent = () => createPgUsageRegister(database.db).spent(PAOLA.id, new Date())
    const before = await spent()
    const again = await advice.ask('aurora', PAOLA, 'owner', { kind: 'today.close', input: null })
    await run()

    expect(await advice.state('aurora', PAOLA.id, again.id)).toMatchObject({ error: null })
    expect(given).toHaveLength(1)
    expect(await spent()).toBe(before)

    const unread = await advice.ask('aurora', PAOLA, 'owner', { kind: 'today.close', input: null })
    await advice.run(inLine.shift() as never, {
      advisor,
      judge,
      views: createFsRunViews(join(dataFolder, 'viste')),
    })
    expect(await advice.state('aurora', PAOLA.id, unread.id)).toMatchObject({ error: 'not_served' })
  })
})
