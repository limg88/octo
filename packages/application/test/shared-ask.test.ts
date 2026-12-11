import { DomainError, type DraftAnswer, type Evidence, type QuestionRecord } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  type AgentRunner,
  type AskedState,
  type AskRequest,
  createSharedAsk,
  type RunDeps,
  withRevisions,
} from '../src/index.ts'

const PAOLA = { id: 'u-paola', name: 'Paola Verdi' }
const BUDGET = { monthlyCapUsd: 1, reservationUsd: 0.4 }
const QUOTE = 'La consegna del modulo ordini è fissata al 12 dicembre 2026.'
const STATE = 'wiki/stato.md'
const SECRET = '_octo/.riservato/compensi.md'
const TITLED_TEXT = '_octo/riunioni/2026-12-03_verbale/report.md'
const KEPT_TEXT = '_octo/riunioni/2026-12-02_avvio/report.md'
const DRAFT: DraftAnswer = {
  text: 'Il 12 dicembre [1].',
  citations: [{ n: 1, path: STATE, quote: QUOTE }],
  missing: [],
}

const IMPORTED = 'Documenti funzionali/Piano.docx'

function setup() {
  const asked = new Map<string, AskedState>()
  const usage = new Map<string, { reserved: boolean; costUsd: number; model: string | null }>()
  const sent: string[] = []
  const views: Array<{ kept: string[]; closed: boolean }> = []
  let next = 0
  const ask = createSharedAsk({
    asked: {
      queue: async (question) => {
        asked.set(question.id, { asked: question, status: 'queued', progress: null, record: null })
      },
      find: async (_project, id) => asked.get(id) ?? null,
      running: async (_project, id, progress) => {
        const state = asked.get(id)
        if (state?.status !== 'queued' && state?.status !== 'running') return false
        asked.set(id, { ...state, status: 'running', progress })
        return true
      },
      finish: async (_project, id, record) => {
        const state = asked.get(id)
        if (state && state.status !== 'done') {
          asked.set(id, { ...state, status: 'done', progress: null, record })
        }
      },
      stop: async (_project, id, record) => {
        const state = asked.get(id)
        if (!state || state.status === 'done') return null
        if (state.status === 'queued') {
          asked.set(id, { ...state, status: 'done', progress: null, record })
          return 'closed'
        }
        asked.set(id, { ...state, status: 'stopping' })
        return 'stopping'
      },
      pending: async (_project, personId) =>
        [...asked.values()].filter(
          (state) => state.asked.person.id === personId && state.status !== 'done',
        ),
      answered: async (_project, personId) =>
        [...asked.values()]
          .filter((state) => state.asked.person.id === personId && state.record !== null)
          .map((state) => state.record as QuestionRecord),
      interrupted: async () =>
        [...asked.values()]
          .filter((state) => state.status === 'running' || state.status === 'stopping')
          .map((state) => state.asked),
    },
    usage: {
      reserve: async (run, budget) => {
        const spent = [...usage.values()].reduce((sum, entry) => sum + entry.costUsd, 0)
        if (spent + budget.reservationUsd > budget.monthlyCapUsd) return false
        usage.set(run.id, { reserved: true, costUsd: budget.reservationUsd, model: null })
        return true
      },
      settle: async (id, used) => {
        usage.set(id, { reserved: false, costUsd: used.costUsd, model: used.model })
      },
      release: async (id) => {
        if (usage.get(id)?.reserved) usage.delete(id)
      },
      spent: async () => 0,
    },
    budget: BUDGET,
    queue: {
      send: async (run) => {
        sent.push(run.questionId)
      },
    },
    acquisitions: {
      register: async () => [
        { id: 'e-1', path: STATE, sha256: 'a'.repeat(64), size: 10, revision: 3 },
        { id: 'e-2', path: SECRET, sha256: 'b'.repeat(64), size: 10, revision: 1 },
      ],
      revision: async (_project, path, revision) => {
        if (path === SECRET) return { sha256: 'sha-1', current: 1 }
        return path === STATE && revision <= 3 ? { sha256: `sha-${revision}`, current: 3 } : null
      },
    },
    originals: {
      get: async (projectId, id) =>
        projectId === 'aurora' && id === IMPORTED ? new TextEncoder().encode('il documento') : null,
    },
    contents: {
      read: async (_project, sha256) =>
        sha256 === 'sha-1'
          ? new TextEncoder().encode('testo di allora')
          : sha256 === 'a'.repeat(64)
            ? new TextEncoder().encode('il file com’è')
            : null,
    },
    texts: {
      ofFile: async (_project, path) =>
        path === KEPT_TEXT || path === SECRET
          ? [
              {
                text: { title: 'Avvio della fase due' } as never,
                passages: [
                  { part: 0, pages: null, seconds: null, text: 'Prima parte.' },
                  { part: 1, pages: null, seconds: null, text: 'Seconda parte.' },
                ],
              },
            ]
          : path === TITLED_TEXT
            ? [
                {
                  text: { title: 'Avvio della fase due' } as never,
                  passages: [
                    { part: 0, pages: null, seconds: null, text: '# Verbale' },
                    { part: 1, pages: null, seconds: null, text: 'Seconda parte.' },
                  ],
                },
              ]
            : [],
    },
    evidence: {
      read: async (_folder, path): Promise<Evidence> =>
        path === STATE || path.endsWith('transcript.md') || path.startsWith('_octo/consultazioni/')
          ? { kind: 'found', text: `# Stato\n\n${QUOTE}\n`, modifiedAt: '2026-11-21T10:00:00Z' }
          : { kind: 'missing' },
    },
    projectFolder: (projectId) => `/dati/${projectId}`,
    clock: { now: () => new Date('2026-11-21T10:00:00Z') },
    ids: { next: () => `id-${++next}` },
    stopPollMs: 5,
  })
  const runWith = (agent: Partial<AgentRunner>, work?: RunDeps['work']): RunDeps => ({
    agent: {
      status: async () => ({ available: true, version: 'test' }),
      ask: async () => DRAFT,
      compute: async () => DRAFT,
      ...agent,
    },
    views: {
      open: async (projectFolder, runId, excluded) => {
        const view = { kept: [STATE, SECRET].filter((path) => !excluded(path)), closed: false }
        views.push(view)
        return {
          folder: `${projectFolder}/../viste/${runId}`,
          close: async () => {
            view.closed = true
          },
        }
      },
    },
    ...(work ? { work } : {}),
  })
  const put = (input: Partial<{ question: string; compute: boolean }> = {}) =>
    ask.ask('aurora', PAOLA, 'owner', {
      question: input.question ?? 'Quando si consegna?',
      conversationId: null,
      compute: input.compute ?? false,
    })
  return { ask, asked, usage, sent, views, runWith, put }
}

describe('«Chiedi» on a shared project', () => {
  it('sets aside the share of a run and puts the question in line', async () => {
    const { put, asked, usage, sent } = setup()

    const { id } = await put({ question: '  Quando si consegna?  ' })

    expect(sent).toEqual([id])
    expect(asked.get(id)?.asked).toMatchObject({
      question: 'Quando si consegna?',
      person: PAOLA,
      role: 'owner',
      askedAt: '2026-11-21T10:00:00.000Z',
    })
    expect(usage.get(id)).toEqual({ reserved: true, costUsd: 0.4, model: null })
  })

  it('refuses a question with no words, and one over the cap, before anything is put in line', async () => {
    const { put, sent } = setup()
    await expect(put({ question: '   ' })).rejects.toMatchObject({ code: 'empty_question' })
    await put()
    await put()

    await expect(put()).rejects.toMatchObject({ code: 'usage_cap_reached' })
    expect(sent).toHaveLength(2)
  })

  it('answers on a view without what is kept from the provider, and notes the revision cited', async () => {
    const { ask, put, runWith, views, usage } = setup()
    const { id } = await put()
    let told: AskRequest | null = null

    await ask.run(
      { projectId: 'aurora', questionId: id },
      runWith({
        ask: async (request) => {
          told = request
          request.onModel?.('claude-test')
          request.onProgress?.({ kind: 'reading', target: STATE })
          request.onUsage?.({
            inputTokens: 10,
            outputTokens: 2,
            cacheWriteTokens: 0,
            cacheReadTokens: 0,
            costUsd: 0.03,
          })
          return DRAFT
        },
      }),
    )

    expect(views).toEqual([{ kept: [STATE], closed: true }])
    expect((told as AskRequest | null)?.projectFolder).toBe(`/dati/aurora/../viste/${id}`)
    const state = await ask.state('aurora', PAOLA.id, id)
    expect(state.status).toBe('done')
    expect(state.record?.answer?.citations[0]).toMatchObject({
      status: 'verified',
      evidence: { id: 'e-1', revision: 3 },
    })
    expect(usage.get(id)).toEqual({ reserved: false, costUsd: 0.03, model: 'claude-test' })
    expect(await ask.history('aurora', PAOLA.id)).toEqual([state.record])
  })

  it('says where a passage read only for the answer is, since its file is gone with the view', async () => {
    const { ask, put, runWith } = setup()
    const { id } = await put()
    const transcript = '_octo/riunioni/2026-11-10_kickoff/transcript.md'
    const origin = { name: 'Brainy', url: 'https://brainy.example/w/1/trascrizione' }
    const cited: DraftAnswer = {
      text: 'Lo ha detto Anna [1], e lo dice lo stato [2].',
      citations: [
        { n: 1, path: transcript, quote: QUOTE },
        { n: 2, path: STATE, quote: QUOTE },
      ],
      missing: [],
    }
    const run = runWith({ ask: async () => cited })
    // A tool of the desk wrote the transcript in the view while the run went.
    const reading: RunDeps = {
      ...run,
      desk: { open: () => ({ access: { url: '', credential: '', tools: [] }, close: () => {} }) },
      tools: async (_project, _person, place) => {
        place.outside.set(transcript, origin)
        return {
          tools: [{ name: 'read_transcript', description: '', input: {}, call: async () => '' }],
          unlinked: [],
        }
      },
    }

    await ask.run({ projectId: 'aurora', questionId: id }, reading)

    const [said, state] = (await ask.state('aurora', PAOLA.id, id)).record?.answer?.citations ?? []
    expect(said).toMatchObject({ path: transcript, status: 'verified', origin })
    expect(said?.evidence).toBeUndefined()
    // A file of the project is opened as before: it has a revision, and no other place.
    expect(state).toMatchObject({ evidence: { id: 'e-1', revision: 3 } })
    expect(state?.origin).toBeUndefined()
  })

  it('opens the desk to a question with the tools of who asked, and closes it when the run ends', async () => {
    const { ask, put, runWith } = setup()
    const { id } = await put()
    const found = '_octo/consultazioni/documenti-1-1.md'
    const origin = { name: 'Galley', url: 'https://galley.example/documents/1' }
    const asking = {
      tool: 'search_documents',
      asked: 'penali',
      found: 1,
      outcome: 'found',
    } as const
    const desks: Array<{ tools: string[]; closed: boolean }> = []
    const given: Array<AskRequest['desk']> = []
    const places: Array<AskRequest['place']> = []
    const toolsFor: Array<{ projectId: string; personId: string; folder: string }> = []
    const run = runWith({
      ask: async (request) => {
        given.push(request.desk)
        places.push(request.place)
        return {
          text: 'Le penali sono dello 0,5% [1].',
          citations: [{ n: 1, path: found, quote: QUOTE }],
          missing: [],
        }
      },
    })

    await ask.run(
      { projectId: 'aurora', questionId: id },
      {
        ...run,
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
          toolsFor.push({ projectId, personId, folder: place.folder })
          // What a tool writes in the view while the run goes is noted with where it is.
          place.outside.set(found, origin)
          place.trace.push(asking)
          return {
            tools: [{ name: 'search_documents', description: '', input: {}, call: async () => '' }],
            unlinked: ['brainy'],
          }
        },
      },
    )

    expect(toolsFor).toEqual([
      { projectId: 'aurora', personId: PAOLA.id, folder: expect.stringContaining(id) },
    ])
    // The engine of the server reads the project through its tools: it is told which, and how far.
    expect(places).toEqual([
      { projectId: 'aurora', reach: { role: 'owner', destination: 'interna' } },
    ])
    expect(given).toEqual([
      { url: 'http://127.0.0.1:1/mcp', credential: 'c', tools: ['search_documents'] },
    ])
    expect(desks).toEqual([{ tools: ['search_documents'], closed: true }])
    const [cited] = (await ask.state('aurora', PAOLA.id, id)).record?.answer?.citations ?? []
    expect(cited).toMatchObject({ path: found, status: 'verified', origin })
    // What was asked, and what could not be, stay with the answer.
    const record = (await ask.state('aurora', PAOLA.id, id)).record
    expect(record?.consultations).toEqual([asking])
    expect(record?.unlinked).toEqual(['brainy'])
  })

  it('asks of the files alone when who asked has no tool, or the tools cannot be had', async () => {
    const { ask, put, runWith } = setup()
    const given: Array<AskRequest['desk']> = []
    const run = runWith({
      ask: async (request) => {
        given.push(request.desk)
        return DRAFT
      },
    })
    const desk = {
      open: () => {
        throw new Error('the desk must stay closed')
      },
    }

    const none = await put()
    await ask.run(
      { projectId: 'aurora', questionId: none.id },
      { ...run, desk, tools: async () => ({ tools: [], unlinked: [] }) },
    )
    const broken = await put()
    await ask.run(
      { projectId: 'aurora', questionId: broken.id },
      {
        ...run,
        desk,
        tools: async () => {
          throw new Error('Galley is down')
        },
      },
    )

    expect(given).toEqual([undefined, undefined])
    expect((await ask.state('aurora', PAOLA.id, none.id)).record?.consultations).toBeUndefined()
    expect((await ask.state('aurora', PAOLA.id, broken.id)).record?.answer).not.toBeNull()
  })

  it('counts a run that does not say what it used for what was set aside', async () => {
    const { ask, put, runWith, usage } = setup()
    const { id } = await put()

    await ask.run({ projectId: 'aurora', questionId: id }, runWith({}))

    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.4 })
  })

  it('counts a run the model refused for what was set aside, and keeps the refusal as the outcome', async () => {
    const { ask, put, runWith, usage, views } = setup()
    const { id } = await put()
    const refusing = runWith({
      ask: async () => {
        throw new DomainError('agent_limit_reached')
      },
    })

    await ask.run({ projectId: 'aurora', questionId: id }, refusing)

    expect((await ask.state('aurora', PAOLA.id, id)).record).toMatchObject({
      answer: null,
      error: 'agent_limit_reached',
    })
    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.4 })
    expect(views[0]?.closed).toBe(true)
  })

  it('counts a run that broke after it was handed to the model', async () => {
    const { ask, put, runWith, usage } = setup()
    const { id } = await put()
    const breaking = runWith({
      ask: async () => {
        throw new Error('the run broke')
      },
    })

    await ask.run({ projectId: 'aurora', questionId: id }, breaking)

    expect((await ask.state('aurora', PAOLA.id, id)).record).toMatchObject({
      answer: null,
      error: 'agent_failed',
    })
    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.4 })
  })

  it('gives back the share of a run that never reached the model', async () => {
    const { ask, put, runWith, usage } = setup()
    const unsigned = await put()
    const refused = runWith({
      ask: async () => {
        throw new DomainError('agent_not_signed_in')
      },
    })
    await ask.run({ projectId: 'aurora', questionId: unsigned.id }, refused)
    expect(usage.has(unsigned.id)).toBe(false)

    const early = await put()
    const noView = {
      ...runWith({}),
      views: {
        open: async () => {
          throw new Error('the disk is full')
        },
      },
    }
    await ask.run({ projectId: 'aurora', questionId: early.id }, noView)
    expect((await ask.state('aurora', PAOLA.id, early.id)).record?.error).toBe('agent_failed')
    expect(usage.has(early.id)).toBe(false)
  })

  it('answers with calculations only where the worker has a place for them', async () => {
    const { ask, put, runWith } = setup()
    const without = await put({ compute: true })
    await ask.run({ projectId: 'aurora', questionId: without.id }, runWith({}))
    expect((await ask.state('aurora', PAOLA.id, without.id)).record?.error).toBe(
      'fence_unavailable',
    )

    const computed = await put({ compute: true })
    const work = {
      create: async () => '/dati/lavoro/q',
      files: async () => [],
      read: async () => new Uint8Array(),
      write: async () => undefined,
    }
    await ask.run({ projectId: 'aurora', questionId: computed.id }, runWith({}, work))
    expect((await ask.state('aurora', PAOLA.id, computed.id)).record).toMatchObject({
      error: null,
      work: { files: [], keptIn: null },
    })
  })

  it('shows a question only to who asked it', async () => {
    const { ask, put } = setup()
    const { id } = await put()

    await expect(ask.state('aurora', 'u-altro', id)).rejects.toMatchObject({
      code: 'question_not_found',
    })
    await expect(ask.state('aurora', PAOLA.id, 'id-mai')).rejects.toMatchObject({
      code: 'question_not_found',
    })
  })

  it('reads a source as it is now, or as it was at a revision', async () => {
    const { ask } = setup()

    expect(await ask.source('aurora', STATE, null)).toEqual({
      text: `# Stato\n\n${QUOTE}\n`,
      revision: null,
      current: null,
    })
    expect(await ask.source('aurora', 'manca.md', null)).toMatchObject({ text: null })
    // A text the server keeps with no file beside it is read from what was kept of it.
    expect(await ask.source('aurora', KEPT_TEXT, null)).toEqual({
      text: '# Avvio della fase due\n\nPrima parte.\n\nSeconda parte.\n',
      revision: null,
      current: null,
    })
    // A text that opens with its own heading keeps it, and is given no second one.
    expect((await ask.source('aurora', TITLED_TEXT, null)).text).toBe(
      '# Verbale\n\nSeconda parte.\n',
    )
    // Never what is not a source, wherever it is kept.
    expect(await ask.source('aurora', SECRET, null)).toMatchObject({ text: null })
    expect(await ask.source('aurora', STATE, 1)).toEqual({
      text: 'testo di allora',
      revision: 1,
      current: 3,
    })
    // A revision whose content is no longer kept, and one the file never had.
    expect(await ask.source('aurora', STATE, 2)).toEqual({ text: null, revision: 2, current: 3 })
    expect(await ask.source('aurora', STATE, 9)).toEqual({ text: null, revision: 9, current: null })
    // What is never a source has no revision to open, even where the register knows one.
    expect(await ask.source('aurora', SECRET, 1)).toEqual({
      text: null,
      revision: 1,
      current: null,
    })
  })

  it('closes with a failure what a worker left without an outcome, and counts it', async () => {
    const { ask, put, asked, usage } = setup()
    const { id } = await put()
    const state = asked.get(id) as AskedState
    asked.set(id, { ...state, status: 'running' })

    expect(await ask.recover()).toBe(1)

    expect(asked.get(id)).toMatchObject({ status: 'done', record: { error: 'agent_failed' } })
    // Nobody knows how far that run went: it is counted for what was set aside.
    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.4 })
    expect(await ask.recover()).toBe(0)
  })

  it('says what a person asked and has no outcome yet, and to nobody else', async () => {
    const { ask, put, asked } = setup()
    const waiting = await put({ question: 'Che cosa manca?' })
    const going = await put()
    const state = asked.get(going.id) as AskedState
    const step = { kind: 'reading', target: STATE } as const
    asked.set(going.id, { ...state, status: 'running', progress: step })

    expect(await ask.pending('aurora', PAOLA.id)).toEqual([
      {
        id: waiting.id,
        question: 'Che cosa manca?',
        conversationId: null,
        askedAt: '2026-11-21T10:00:00.000Z',
        status: 'queued',
        progress: null,
      },
      expect.objectContaining({ id: going.id, status: 'running', progress: step }),
    ])
    expect(await ask.pending('aurora', 'u-altro')).toEqual([])
  })

  it('stops a question still in line at once, gives its share back and never runs it', async () => {
    const { ask, put, asked, usage, runWith } = setup()
    const { id } = await put()
    let reached = false

    await ask.stop('aurora', PAOLA.id, id)

    expect(asked.get(id)).toMatchObject({ status: 'done', record: { error: 'agent_cancelled' } })
    expect(usage.has(id)).toBe(false)
    const agent = runWith({
      ask: async () => {
        reached = true
        return DRAFT
      },
    })
    await ask.run({ projectId: 'aurora', questionId: id }, agent)
    expect(reached).toBe(false)
    expect(await ask.pending('aurora', PAOLA.id)).toEqual([])
    // Stopping it again, or stopping one of somebody else, changes nothing.
    await ask.stop('aurora', PAOLA.id, id)
    await expect(ask.stop('aurora', 'u-altro', id)).rejects.toMatchObject({
      code: 'question_not_found',
    })
    expect(asked.get(id)?.record?.error).toBe('agent_cancelled')
  })

  it('tells the run to let go when who asked stops it, and counts what was handed to the model', async () => {
    const { ask, put, asked, usage, runWith } = setup()
    const { id } = await put()
    const agent = runWith({
      ask: (request) =>
        new Promise((_resolve, reject) => {
          request.onProgress?.({ kind: 'reading', target: STATE })
          request.signal?.addEventListener('abort', () =>
            reject(new DomainError('agent_cancelled')),
          )
          void ask.stop('aurora', PAOLA.id, id)
        }),
    })

    await ask.run({ projectId: 'aurora', questionId: id }, agent)

    expect(asked.get(id)).toMatchObject({ status: 'done', record: { error: 'agent_cancelled' } })
    // The run reached the model and did not say what it used: counted for what was set aside.
    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.4 })
  })

  it('counts a stopped run for what it said it used before it let go, not for the whole share', async () => {
    const { ask, put, usage, runWith } = setup()
    const { id } = await put()
    const used = {
      inputTokens: 1200,
      outputTokens: 80,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      costUsd: 0.05,
    }
    const agent = runWith({
      ask: (request) =>
        new Promise((_resolve, reject) => {
          request.signal?.addEventListener('abort', () => {
            // As the engine does when a run falls after a call that came back.
            request.onUsage?.(used)
            reject(new DomainError('agent_cancelled'))
          })
          void ask.stop('aurora', PAOLA.id, id)
        }),
    })

    await ask.run({ projectId: 'aurora', questionId: id }, agent)

    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.05 })
  })

  it('closes a question asked to stop that no worker holds any more', async () => {
    const { ask, put, asked, usage, runWith } = setup()
    const { id } = await put()
    const state = asked.get(id) as AskedState
    asked.set(id, { ...state, status: 'running' })
    await ask.stop('aurora', PAOLA.id, id)
    expect(asked.get(id)?.status).toBe('stopping')
    // A step told late does not bring it back.
    expect(asked.get(id)?.progress).toBeNull()

    await ask.run({ projectId: 'aurora', questionId: id }, runWith({}))

    expect(asked.get(id)).toMatchObject({ status: 'done', record: { error: 'agent_cancelled' } })
    expect(usage.get(id)).toMatchObject({ reserved: false, costUsd: 0.4 })
  })
})

describe('the original of a source of a shared project', () => {
  const read = (found: { name: string; content: Uint8Array } | null) =>
    found === null ? null : { name: found.name, text: new TextDecoder().decode(found.content) }

  it('is the file the register holds, by its name, also asked from the text read out of it', async () => {
    const { ask } = setup()
    const whole = { name: 'stato.md', text: 'il file com’è' }
    expect(read(await ask.original('aurora', STATE))).toEqual(whole)
    expect(read(await ask.original('aurora', `_octo/testo/${STATE}.md`))).toEqual(whole)
  })

  it('is the file the import kept in the storage of the originals, when the register has none', async () => {
    const { ask } = setup()
    const imported = { name: 'Piano.docx', text: 'il documento' }
    expect(read(await ask.original('aurora', `_octo/testo/${IMPORTED}.md`))).toEqual(imported)
    expect(read(await ask.original('aurora', IMPORTED))).toEqual(imported)
  })

  it('is nothing for a file the register does not hold, or one that is never a source', async () => {
    const { ask } = setup()
    expect(await ask.original('aurora', 'wiki/non-esiste.md')).toBeNull()
    expect(await ask.original('aurora', SECRET)).toBeNull()
  })
})

describe('the revision a citation opens at', () => {
  it('is that of the file a document was read from, as for a file cited by its path', () => {
    const report = '_octo/riunioni/2026-12-02_kickoff/report.md'
    const register = [{ id: 'e-9', path: report, sha256: 'c'.repeat(64), size: 1, revision: 2 }]
    const answer = {
      text: '',
      missing: [],
      markersWithoutCitation: [],
      citations: [
        {
          kind: 'document' as const,
          n: 1,
          document: 'rec-7',
          quote: 'q',
          status: 'verified' as const,
          modifiedAt: null,
          file: report,
        },
        // Read outside the project: no file, nothing to open at a revision.
        {
          kind: 'document' as const,
          n: 2,
          document: 'doc-42',
          quote: 'q',
          status: 'verified' as const,
          modifiedAt: null,
        },
      ],
    }
    const [inProject, outside] = withRevisions(answer, register).citations
    expect(inProject).toMatchObject({ evidence: { id: 'e-9', revision: 2 } })
    expect(outside).not.toHaveProperty('evidence')
  })
})
