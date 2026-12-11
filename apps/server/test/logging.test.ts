import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type AppDeps, buildApp } from '../src/app.ts'
import { beating, isBeating } from '../src/heartbeat.ts'
import { tellingRuns } from '../src/logging.ts'

describe('what the server writes in its log', () => {
  const lines: string[] = []
  const app = buildApp({
    ...({} as AppDeps),
    web: null,
    webFolder: null,
    publisher: null,
    logger: { write: (line) => lines.push(line) },
  })
  beforeAll(() => app.ready())
  afterAll(() => app.close())

  it('never writes what follows the question mark of an address: a sign-in comes back there', async () => {
    await app.inject('/web-config?code=codice-di-accesso&state=stato')

    const written = lines.join('')
    expect(written).toContain('"url":"/web-config"')
    expect(written).not.toContain('codice-di-accesso')
    expect(written).not.toContain('stato')
  })

  it('does not write the checks of its health, asked every few seconds', async () => {
    lines.length = 0
    const response = await app.inject('/health')

    expect(response.statusCode).toBe(200)
    expect(lines).toEqual([])
  })
})

describe('what the worker says of a run', () => {
  const RUN = { projectId: 'aurora', questionId: 'q-1', kind: 'deliverable' as const }

  it('says which run started and how it ended, and nothing of what was asked', async () => {
    const said: string[] = []
    const times = [1_000, 3_500]
    const run = tellingRuns(
      async () => {},
      (line) => said.push(line),
      () => times.shift() ?? 0,
    )

    await run(RUN)

    expect(said).toEqual([
      'run deliverable q-1 of aurora: started',
      'run deliverable q-1 of aurora: ended in 2.5s',
    ])
  })

  it('says a run failed, with the name of the error and never its text, and fails with it', async () => {
    const said: string[] = []
    const run = tellingRuns(
      async () => {
        throw new TypeError('the text of a question')
      },
      (line) => said.push(line),
      () => 0,
    )

    await expect(run({ projectId: 'aurora', questionId: 'q-2' })).rejects.toThrow(TypeError)
    expect(said.at(-1)).toBe('run ask q-2 of aurora: failed in 0s (TypeError)')
  })
})

describe('the sign of life of the worker', () => {
  let folder: string
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'octo-heartbeat-'))
  })
  afterAll(() => rm(folder, { recursive: true, force: true }))

  it('is fresh while what it checks answers, and stale when it stops answering', async () => {
    const file = join(folder, 'alive')
    let answers = true
    const check = async () => {
      if (!answers) throw new Error('no database')
    }
    expect(await isBeating(file, 1_000)).toBe(false)

    const heart = beating(file, check, 5)
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(await isBeating(file, 1_000)).toBe(true)

    answers = false
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(await isBeating(file, 30)).toBe(false)
    heart.stop()
  })
})
