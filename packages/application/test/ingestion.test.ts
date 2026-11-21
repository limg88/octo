import { createHash } from 'node:crypto'
import type {
  Acquisition,
  DomainError,
  EvidenceChange,
  EvidencePart,
  RegisteredEvidence,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createIngestion } from '../src/index.ts'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const shaOf = (text: string): string => createHash('sha256').update(text).digest('hex')
const announced = (path: string, text: string) => ({ path, sha256: shaOf(text) })
const codeOf = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'no failure',
    (error: DomainError) => error.code,
  )

function setup() {
  const acquisitions = new Map<string, Acquisition>()
  const parts = new Map<string, EvidencePart[]>()
  const register: RegisteredEvidence[] = []
  const folder = new Map<string, string>()
  const kept = new Set<string>()
  let failPublish = false
  let nextId = 0
  const ingestion = createIngestion({
    acquisitions: {
      revision: async () => null,
      classify: async () => false,
      find: async (projectId, id) => {
        const found = acquisitions.get(id)
        return found?.projectId === projectId ? found : null
      },
      open: async (acquisition) => void acquisitions.set(acquisition.id, acquisition),
      addPart: async (_projectId, id, part) => {
        const others = (parts.get(id) ?? []).filter((other) => other.path !== part.path)
        parts.set(id, [...others, part])
      },
      parts: async (_projectId, id) => parts.get(id) ?? [],
      register: async () => [...register],
      publish: async (acquisition, changes: readonly EvidenceChange[], outcome) => {
        if (failPublish) throw new Error('the database is away')
        for (const { isNew, ...evidence } of changes) {
          const at = register.findIndex((other) => other.id === evidence.id)
          if (isNew || at < 0) register.push(evidence)
          else register[at] = evidence
        }
        acquisitions.set(acquisition.id, { ...acquisition, outcome })
      },
    },
    contents: {
      keep: async (_projectId, content) => {
        const sha256 = createHash('sha256').update(content).digest('hex')
        kept.add(sha256)
        return { sha256, size: content.byteLength }
      },
      place: async (_projectId, path, sha256) => void folder.set(path, sha256),
      read: async () => null,
    },
    ids: { next: () => `e-${++nextId}` },
    clock: { now: () => new Date('2026-11-21T10:00:00Z') },
  })
  const send = (id: string, path: string, text: string) =>
    ingestion.upload('aurora', id, announced(path, text), bytes(text))
  return {
    ingestion,
    send,
    folder,
    register,
    kept,
    failPublishing: (fail: boolean) => {
      failPublish = fail
    },
  }
}

const IMPORT = { source: 'lettore', mode: 'full' }

describe('the ingestion of a shared project', () => {
  it('shows nothing until the confirmation, then publishes folder and register together', async () => {
    const { ingestion, send, folder, register } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)
    await send('a-1', 'stato.md', 'uno')
    await send('a-1', '_octo/rischi.md', 'due')
    expect([folder.size, register.length]).toEqual([0, 0])

    const outcome = await ingestion.confirm('aurora', 'a-1', [
      announced('stato.md', 'uno'),
      announced('_octo/rischi.md', 'due'),
    ])

    expect(outcome).toEqual({ added: 2, changed: 0, unchanged: 0 })
    expect(folder.get('stato.md')).toBe(shaOf('uno'))
    expect(
      (await ingestion.register('aurora')).map(({ path, revision }) => [path, revision]),
    ).toEqual([
      ['stato.md', 1],
      ['_octo/rischi.md', 1],
    ])
  })

  it('changes nothing when the same acquisition is opened, sent or confirmed again', async () => {
    const { ingestion, send, register } = setup()
    const expected = [announced('stato.md', 'uno')]
    await ingestion.open('aurora', 'a-1', IMPORT)
    await send('a-1', 'stato.md', 'uno')
    const first = await ingestion.confirm('aurora', 'a-1', expected)

    await ingestion.open('aurora', 'a-1', IMPORT)
    const again = await ingestion.confirm('aurora', 'a-1', expected)

    expect(again).toEqual(first)
    expect(register).toHaveLength(1)
    // A new attempt may send again what it sent; anything else comes too late.
    expect(await send('a-1', 'stato.md', 'uno')).toMatchObject({ path: 'stato.md' })
    expect(await codeOf(send('a-1', 'stato.md', 'cambiato'))).toBe('acquisition_invalid')
    expect(await codeOf(send('a-1', 'altro.md', 'tre'))).toBe('acquisition_invalid')
  })

  it('gives a new revision to a file that changed, and none to one that did not', async () => {
    const { ingestion, send, register } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)
    await send('a-1', 'stato.md', 'uno')
    await send('a-1', 'rischi.md', 'due')
    await ingestion.confirm('aurora', 'a-1', [
      announced('stato.md', 'uno'),
      announced('rischi.md', 'due'),
    ])

    await ingestion.open('aurora', 'a-2', { source: 'lettore', mode: 'partial', period: '2026-11' })
    await send('a-2', 'stato.md', 'uno, cambiato')
    await send('a-2', 'rischi.md', 'due')
    const outcome = await ingestion.confirm('aurora', 'a-2', [
      announced('stato.md', 'uno, cambiato'),
      announced('rischi.md', 'due'),
    ])

    expect(outcome).toEqual({ added: 0, changed: 1, unchanged: 1 })
    expect(register.map(({ id, path, revision }) => [id, path, revision])).toEqual([
      ['e-1', 'stato.md', 2],
      ['e-2', 'rischi.md', 1],
    ])
  })

  it('publishes nothing when a part announced did not arrive', async () => {
    const { ingestion, send, folder, register } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)
    await send('a-1', 'stato.md', 'uno')

    const code = await codeOf(
      ingestion.confirm('aurora', 'a-1', [
        announced('stato.md', 'uno'),
        announced('manca.md', 'x'),
      ]),
    )

    expect(code).toBe('acquisition_incomplete')
    expect([folder.size, register.length]).toEqual([0, 0])
  })

  it('publishes only what the confirmation names, whatever else was sent', async () => {
    const { ingestion, send, folder } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)
    await send('a-1', 'stato.md', 'uno')
    await send('a-1', 'di-troppo.md', 'x')

    await ingestion.confirm('aurora', 'a-1', [announced('stato.md', 'uno')])

    expect([...folder.keys()]).toEqual(['stato.md'])
  })

  it('refuses a content that is not what was announced, a path that leaves the folder, a hash that is none', async () => {
    const { ingestion, send, kept } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)

    const forged = ingestion.upload('aurora', 'a-1', announced('stato.md', 'uno'), bytes('altro'))
    expect(await codeOf(forged)).toBe('acquisition_invalid')
    expect(await codeOf(send('a-1', '../fuori.md', 'uno'))).toBe('acquisition_invalid')
    expect(kept.has(shaOf('uno'))).toBe(false)
    const noHash = ingestion.upload('aurora', 'a-1', { path: 'a.md', sha256: 'abc' }, bytes('uno'))
    expect(await codeOf(noHash)).toBe('acquisition_invalid')
  })

  it('refuses an opening that is not one, and the same id opened with other words', async () => {
    const { ingestion } = setup()

    expect(await codeOf(ingestion.open('aurora', '', IMPORT))).toBe('acquisition_invalid')
    expect(await codeOf(ingestion.open('aurora', 'a-1', { source: ' ', mode: 'full' }))).toBe(
      'acquisition_invalid',
    )
    expect(
      await codeOf(ingestion.open('aurora', 'a-1', { source: 'lettore', mode: 'tutto' })),
    ).toBe('acquisition_invalid')
    await ingestion.open('aurora', 'a-1', IMPORT)
    expect(await codeOf(ingestion.open('aurora', 'a-1', { source: 'jira', mode: 'full' }))).toBe(
      'acquisition_invalid',
    )
  })

  it('lets only an import, opened by who may configure, write what Octo is configured with', async () => {
    const { ingestion, send, folder } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)
    const whole = { source: 'import', mode: 'full' }

    expect(await codeOf(send('a-1', '_octo/.impostazioni/sources.json', '{}'))).toBe(
      'acquisition_invalid',
    )
    expect(await codeOf(send('a-1', '_octo/.deliverable/allineamento/run.py', 'x'))).toBe(
      'acquisition_invalid',
    )
    expect(await codeOf(send('a-1', '_OCTO/.impostazioni/hours.json', '{}'))).toBe(
      'acquisition_invalid',
    )
    expect(await codeOf(ingestion.open('aurora', 'i-1', whole))).toBe('access_denied')

    await ingestion.open('aurora', 'i-1', whole, true)
    await send('i-1', '_octo/.impostazioni/sources.json', '{}')
    await ingestion.confirm('aurora', 'i-1', [announced('_octo/.impostazioni/sources.json', '{}')])
    expect([...folder.keys()]).toEqual(['_octo/.impostazioni/sources.json'])
  })

  it('does not know an acquisition of another project, or one never opened', async () => {
    const { ingestion, send } = setup()
    await ingestion.open('aurora', 'a-1', IMPORT)

    expect(await codeOf(ingestion.confirm('boreale', 'a-1', []))).toBe('acquisition_not_found')
    expect(await codeOf(send('mai-aperta', 'a.md', 'x'))).toBe('acquisition_not_found')
  })

  it('can be confirmed again after a failure: the same contents are placed, the register is written once', async () => {
    const { ingestion, send, register, failPublishing } = setup()
    const expected = [announced('stato.md', 'uno')]
    await ingestion.open('aurora', 'a-1', IMPORT)
    await send('a-1', 'stato.md', 'uno')
    failPublishing(true)
    await expect(ingestion.confirm('aurora', 'a-1', expected)).rejects.toThrow('away')
    expect(register).toHaveLength(0)

    failPublishing(false)

    expect(await ingestion.confirm('aurora', 'a-1', expected)).toEqual({
      added: 1,
      changed: 0,
      unchanged: 0,
    })
    expect(register).toHaveLength(1)
  })
})
