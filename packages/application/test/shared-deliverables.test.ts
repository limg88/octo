import type {
  Consultation,
  DeliverableDraft,
  DeliverableKind,
  Evidence,
  PassageOrigin,
  Versioned,
} from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createSharedDeliverables,
  type DraftRequest,
  type RunPlace,
  type SharedDeliverable,
  type WritingDeps,
} from '../src/index.ts'

const PAOLA = { id: 'u-paola', name: 'Paola Verdi' }
const STATE = 'wiki/stato.md'
const COMPANY = '_octo/fonti/NetSuite/economics.md'
const FEED_NOTE = 'Jira/_lettura.md'
const MEETING_META = 'Meetings/2026-12-01-kickoff/_meta.md'
const FOUND = '_octo/consultazioni/documenti-1-1.md'
const QUOTE = 'Le penali sono dello 0,5% per settimana di ritardo.'
const ORIGIN: PassageOrigin = { name: 'Galley', url: 'https://galley.example/documents/d-1' }
const ASKING: Consultation = {
  tool: 'search_documents',
  asked: 'penali',
  found: 1,
  outcome: 'found',
}
const KINDS = [
  { id: 'sal', title: 'Stato di avanzamento', audience: 'client', fields: [] },
  { id: 'nota', title: 'Nota interna', audience: 'internal', fields: [] },
] as unknown as DeliverableKind[]
const DRAFT: DeliverableDraft = {
  text: 'Le penali sono contenute [1].',
  citations: [{ n: 1, path: FOUND, quote: QUOTE }],
  missing: [],
}

function setup() {
  const records = new Map<string, Versioned<SharedDeliverable>>()
  const sent: string[] = []
  const settled: string[] = []
  const released: string[] = []
  const removed: Array<{ id: string; by: string }> = []
  let next = 0
  const deliverables = createSharedDeliverables({
    shipped: { kinds: async () => KINDS } as never,
    records: {
      list: async () => [...records.values()],
      write: async (
        _project: string,
        _kind: string,
        { id, value, expected }: { id: string; value: SharedDeliverable; expected: number },
        { author }: { author: typeof PAOLA },
      ) => {
        if ((records.get(id)?.version ?? 0) !== expected) return null
        const written = { id, value, version: expected + 1, author, at: '2026-12-04T10:00:00.000Z' }
        records.set(id, written)
        return written
      },
      remove: async (
        _project: string,
        _kind: string,
        { id, expected }: { id: string; expected: number },
        { author }: { author: typeof PAOLA },
      ) => {
        if (records.get(id)?.version !== expected) return false
        removed.push({ id, by: author.name })
        return records.delete(id)
      },
    } as never,
    usage: {
      reserve: async () => true,
      settle: async (id) => {
        settled.push(id)
      },
      release: async (id) => {
        released.push(id)
      },
      spent: async () => 0,
    },
    budget: { monthlyCapUsd: 10, reservationUsd: 0.4 },
    queue: {
      send: async ({ questionId }) => {
        sent.push(questionId)
      },
    },
    acquisitions: {
      register: async () => [
        { id: 'e-1', path: STATE, sha256: 'a'.repeat(64), size: 10, revision: 3, class: 'cliente' },
        { id: 'e-2', path: COMPANY, sha256: 'b'.repeat(64), size: 10, revision: 1, source: 'dwsi' },
      ],
      classify: async () => true,
    } as never,
    texts: {
      files: async () => [
        { path: STATE, class: 'interna' },
        { path: 'Meetings/kickoff.md', class: 'cliente', title: 'Kickoff' },
        { path: 'SOW/sow.md', class: 'interna' },
        { path: COMPANY, class: 'interna' },
        { path: FEED_NOTE, class: 'interna' },
        { path: MEETING_META, class: 'interna' },
      ],
    },
    evidence: {
      read: async (_folder, path): Promise<Evidence> =>
        path === FOUND
          ? { kind: 'found', text: `# sow.pdf\n\n${QUOTE}\n`, modifiedAt: '2026-12-04T10:00:00Z' }
          : { kind: 'missing' },
    },
    renderer: { word: async () => new Uint8Array() },
    projectFolder: (projectId) => `/dati/${projectId}`,
    clock: { now: () => new Date('2026-12-04T10:00:00Z') },
    ids: { next: () => `id-${++next}` },
  })

  const drafts: Array<DraftRequest['desk']> = []
  const reviews: Array<{ deskClosed: boolean }> = []
  const desks: Array<{ tools: string[]; closed: boolean }> = []
  const places: Array<RunPlace & { projectId: string; personId: string }> = []
  let viewClosed = false
  const run = (change: Partial<WritingDeps> = {}): WritingDeps => ({
    writer: {
      draft: async (request) => {
        drafts.push(request.desk)
        return DRAFT
      },
      redTeam: async () => {
        reviews.push({ deskClosed: desks.every((desk) => desk.closed) })
        return { verdict: 'deliverable', findings: [], holds: '' }
      },
      correctKind: async () => {
        throw new Error('not asked here')
      },
    },
    views: {
      open: async (projectFolder, runId) => ({
        folder: `${projectFolder}/../viste/${runId}`,
        close: async () => {
          viewClosed = true
        },
      }),
    },
    desk: {
      open: (tools) => {
        const desk = { tools: tools.map(({ name }) => name), closed: false }
        desks.push(desk)
        return {
          access: { url: 'http://127.0.0.1:1/mcp', credential: 'c', tools: desk.tools },
          close: () => {
            desk.closed = true
          },
        }
      },
    },
    tools: async (projectId, personId, place) => {
      const { folder, project, forClient } = place
      places.push({ projectId, personId, folder, project, forClient })
      // The tool is asked while the draft is written: here, at once.
      place.outside.set(FOUND, ORIGIN)
      place.trace.push(ASKING)
      return {
        tools: [{ name: 'search_documents', description: '', input: {}, call: async () => '' }],
        unlinked: ['brainy'],
      }
    },
    ...change,
  })
  const written = async (kindId: string, deps: WritingDeps) => {
    const { id } = await deliverables.start('aurora', PAOLA, 'owner', { kindId, inputs: {} })
    await deliverables.run({ projectId: 'aurora', questionId: id }, deps)
    return (await deliverables.get('aurora', id)).value.deliverable
  }
  /** A worker that takes a writing and never ends it, as one that stopped half way. */
  const taken = async (id: string): Promise<void> => {
    const never = run({
      writer: { ...run().writer, draft: () => new Promise<DeliverableDraft>(() => {}) },
    })
    void deliverables.run({ projectId: 'aurora', questionId: id }, never)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return {
    written,
    run,
    taken,
    drafts,
    reviews,
    desks,
    places,
    deliverables,
    sent,
    settled,
    released,
    removed,
    closed: () => viewClosed,
  }
}

describe('a deliverable of a shared project that may ask Brainy and Galley', () => {
  it('opens the desk to the draft with the tools of who asked, for the client alone', async () => {
    const made = setup()

    const deliverable = await made.written('sal', made.run())

    expect(made.places).toEqual([
      {
        projectId: 'aurora',
        personId: PAOLA.id,
        folder: '/dati/aurora/../viste/id-1',
        project: '/dati/aurora',
        forClient: true,
      },
    ])
    expect(made.drafts).toEqual([
      { url: 'http://127.0.0.1:1/mcp', credential: 'c', tools: ['search_documents'] },
    ])
    // The reading that attacks the draft asks nothing: the desk is closed before it starts.
    expect(made.reviews).toEqual([{ deskClosed: true }])
    expect(made.desks).toEqual([{ tools: ['search_documents'], closed: true }])
    expect(made.closed()).toBe(true)
    // The passage is checked on its file of the view, and kept with where it is.
    expect(deliverable.status).toBe('review')
    expect(deliverable.draft?.citations).toMatchObject([
      { path: FOUND, status: 'verified', origin: ORIGIN },
    ])
    expect(deliverable.consultations).toEqual([ASKING])
    expect(deliverable.unlinked).toEqual(['brainy'])
  })

  it('tells an engine on the desk where it writes, and checks what it cites on what it read', async () => {
    const made = setup()
    const asked: unknown[] = []
    const read = {
      document: 'mail:posta/a.md',
      name: 'SAL',
      pages: null,
      seconds: null,
      text: `Il cliente scrive: ${QUOTE}`,
      origin: null,
    }
    const onDesk = made.run({
      writer: {
        ...made.run().writer,
        draft: async (request) => {
          asked.push(request.place)
          return {
            text: 'Fatto [1].',
            citations: [{ kind: 'document', n: 1, document: read.document, quote: QUOTE }],
            missing: [],
            read: [read],
          }
        },
        redTeam: async (request) => {
          asked.push(request.place)
          return { verdict: 'deliverable', findings: [], holds: '' }
        },
      },
    })
    const deliverable = await made.written('sal', onDesk)
    const place = { projectId: 'aurora', reach: { role: 'owner', destination: 'cliente' } }
    expect(asked).toEqual([place, place])
    expect(deliverable.draft?.citations).toMatchObject([{ status: 'verified' }])
  })

  it('tells the tools that a deliverable for the company is not for the client', async () => {
    const made = setup()
    await made.written('nota', made.run())
    expect(made.places).toMatchObject([{ forClient: false }])
  })

  it('writes from the files alone without a desk, with no tool, or when the tools cannot be made', async () => {
    const without = setup()
    const { desk: _desk, tools: _tools, ...files } = without.run()
    const plain = await without.written('sal', files)
    expect(without.drafts).toEqual([undefined])
    expect(plain.consultations).toBeUndefined()
    expect(plain.unlinked).toBeUndefined()

    const none = setup()
    await none.written('sal', none.run({ tools: async () => ({ tools: [], unlinked: [] }) }))
    expect(none.drafts).toEqual([undefined])
    expect(none.desks).toEqual([])

    const broken = setup()
    const failing = async () => {
      throw new Error('the service does not answer')
    }
    const still = await broken.written('sal', broken.run({ tools: failing }))
    expect(broken.drafts).toEqual([undefined])
    expect(still.status).toBe('review')
  })

  it('lists who each file may be shown to: the evidence of the register and the texts beside it', async () => {
    // The register says it for a file it holds; a text brought from a folder says its own.
    expect(await setup().deliverables.classes('aurora')).toEqual([
      // A file is found by the title of its text, not by where it is kept.
      { path: 'Meetings/kickoff.md', class: 'cliente', title: 'Kickoff' },
      { path: 'SOW/sow.md', class: 'interna' },
      { path: STATE, class: 'cliente' },
    ])
  })

  it('never lets a file Octo writes for itself or one of the company system be for the client', async () => {
    const { deliverables } = setup()
    const listed = (await deliverables.classes('aurora')).map((file) => file.path)
    for (const path of [COMPANY, FEED_NOTE, MEETING_META]) {
      expect(listed).not.toContain(path)
      await expect(deliverables.classify('aurora', path, 'cliente')).rejects.toThrow(
        'evidence_not_found',
      )
    }
    await expect(deliverables.classify('aurora', STATE, 'cliente')).resolves.toBeUndefined()
  })

  it('closes at the start of a worker the writings a worker left without an outcome', async () => {
    const made = setup()
    // A first draft that was being written fails; a change leaves the draft that was reviewed.
    const first = await made.deliverables.start('aurora', PAOLA, 'owner', {
      kindId: 'sal',
      inputs: {},
    })
    const reviewed = await made.written('sal', made.run())
    const again = await made.deliverables.revise(
      'aurora',
      PAOLA,
      'owner',
      reviewed.id,
      'Più breve.',
      3,
    )
    expect(again.value.deliverable.status).toBe('writing')
    await made.taken(first.id)
    await made.taken(reviewed.id)

    expect(await made.deliverables.recover(['aurora'])).toBe(2)

    const left = (await made.deliverables.get('aurora', first.id)).value.deliverable
    expect(left.status).toBe('failed')
    expect(left.rounds.at(-1)?.error).toBe('agent_failed')
    const kept = (await made.deliverables.get('aurora', reviewed.id)).value.deliverable
    expect(kept.status).toBe('review')
    expect(kept.rounds.at(-1)).toMatchObject({ error: 'agent_failed', request: 'Più breve.' })
    // Nothing is left to close the second time, and a line that reaches one of them writes nothing.
    expect(await made.deliverables.recover(['aurora'])).toBe(0)
    await made.deliverables.run({ projectId: 'aurora', questionId: first.id }, made.run())
    expect((await made.deliverables.get('aurora', first.id)).value.deliverable.status).toBe(
      'failed',
    )
  })

  it('leaves in line at the start of a worker a writing no worker took yet, and writes it', async () => {
    const made = setup()
    const { id } = await made.deliverables.start('aurora', PAOLA, 'owner', {
      kindId: 'sal',
      inputs: {},
    })
    expect((await made.deliverables.get('aurora', id)).value.deliverable.line).toBe('queued')

    expect(await made.deliverables.recover(['aurora'])).toBe(0)
    await made.taken(id)
    expect((await made.deliverables.get('aurora', id)).value.deliverable).toMatchObject({
      status: 'writing',
      line: 'running',
    })
  })

  it('says nothing of the line once a writing has its outcome', async () => {
    const made = setup()
    const reviewed = await made.written('sal', made.run())
    expect(reviewed.status).toBe('review')
    expect(reviewed.line).toBeUndefined()
  })

  it('writes again, on request, a deliverable whose writing failed, and only such a one', async () => {
    const made = setup()
    const { id } = await made.deliverables.start('aurora', PAOLA, 'owner', {
      kindId: 'sal',
      inputs: {},
    })
    await made.taken(id)
    await made.deliverables.recover(['aurora'])
    const failed = await made.deliverables.get('aurora', id)
    expect(failed.value.deliverable.status).toBe('failed')

    const again = await made.deliverables.retry('aurora', PAOLA, 'owner', id, failed.version)

    expect(again.value.deliverable).toMatchObject({ status: 'writing', line: 'queued' })
    expect(again.value.asked.runId).not.toBe(failed.value.asked.runId)
    expect(made.sent).toEqual([id, id])
    const written = await made.written('sal', made.run())
    await expect(
      made.deliverables.retry('aurora', PAOLA, 'owner', written.id, 3),
    ).rejects.toMatchObject({ code: 'deliverable_not_ready' })
  })

  it('takes away a deliverable with no draft, as who asks and at the version they read', async () => {
    const made = setup()
    const LUCIA = { id: 'u-lucia', name: 'Lucia Bruno' }
    const start = () =>
      made.deliverables.start('aurora', PAOLA, 'owner', { kindId: 'sal', inputs: {} })
    // Still in line: nothing was spent, and the share goes back.
    const queued = await start()
    await made.deliverables.remove('aurora', LUCIA, queued.id, queued.version)
    expect(made.released).toEqual([queued.value.asked.runId])
    expect(made.removed).toEqual([{ id: queued.id, by: 'Lucia Bruno' }])
    // Taken by a worker nobody hears of: counted as one that reached the model.
    const running = await start()
    await made.taken(running.id)
    // The page that read it in line is shown where it is now, and nothing is taken away.
    await expect(
      made.deliverables.remove('aurora', PAOLA, running.id, running.version),
    ).rejects.toMatchObject({ code: 'conflict' })
    await made.deliverables.remove('aurora', PAOLA, running.id, running.version + 1)
    expect(made.settled).toEqual([running.value.asked.runId])
    expect(await made.deliverables.list('aurora')).toEqual([])
    await expect(made.deliverables.get('aurora', running.id)).rejects.toMatchObject({
      code: 'deliverable_not_found',
    })
  })

  it('never takes away a deliverable that has a draft, even while a change of it is written', async () => {
    const made = setup()
    const reviewed = await made.written('sal', made.run())
    await expect(made.deliverables.remove('aurora', PAOLA, reviewed.id, 3)).rejects.toMatchObject({
      code: 'deliverable_not_ready',
    })
    const changing = await made.deliverables.revise(
      'aurora',
      PAOLA,
      'owner',
      reviewed.id,
      'Più breve.',
      3,
    )
    await expect(
      made.deliverables.remove('aurora', PAOLA, reviewed.id, changing.version),
    ).rejects.toMatchObject({ code: 'deliverable_not_ready' })
    // Nor one whose change failed: the draft that was reviewed is still there.
    await made.taken(reviewed.id)
    await made.deliverables.recover(['aurora'])
    const kept = await made.deliverables.get('aurora', reviewed.id)
    expect(kept.value.deliverable.status).toBe('review')
    expect(made.removed).toEqual([])
  })
})
