import { describe, expect, it } from 'vitest'
import { createHttpApi } from '../src/http-api.ts'

type Kept = { id: string; version: number; status: string; createdAt: string }

/** Stands in for the server: deliverables with a version, a writing that ends after two looks. */
function server() {
  const kept = new Map<string, Kept>()
  const asked: Array<{ method: string; path: string; body: unknown }> = []
  let looks = 0
  const shared = (one: Kept) => ({
    id: one.id,
    version: one.version,
    value: { deliverable: { id: one.id, status: one.status, createdAt: one.createdAt } },
  })
  const fetched = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    asked.push({ method, path, body })
    const id = /deliverables\/([^/]+)/.exec(path)?.[1]
    const one = id ? kept.get(id) : undefined
    if (path.endsWith('/deliverable-kinds')) return Response.json([{ id: 'stato-avanzamento' }])
    if (method === 'POST' && path.endsWith('/deliverables')) {
      const made = { id: 'd-2', version: 1, status: 'writing', createdAt: '2026-11-21T11:00:00Z' }
      kept.set(made.id, made)
      return Response.json(shared(made), { status: 202 })
    }
    if (method === 'GET' && path.endsWith('/deliverables')) {
      return Response.json([...kept.values()].map(shared))
    }
    if (!one) return Response.json({ error: 'deliverable_not_found' }, { status: 404 })
    if (method === 'GET') {
      looks += 1
      if (one.status === 'writing' && looks >= 2)
        Object.assign(one, { status: 'review', version: one.version + 1 })
      return Response.json(shared(one))
    }
    if (method === 'DELETE' && body.expected === one.version) {
      kept.delete(one.id)
      return Response.json([...kept.values()].map(shared))
    }
    if (body.expected !== one.version) {
      return Response.json({ error: 'conflict', conflict: { id: one.id } }, { status: 409 })
    }
    if (path.endsWith('/approval'))
      Object.assign(one, { status: 'approved', version: one.version + 1 })
    else Object.assign(one, { status: 'writing', version: one.version + 1 })
    looks = 0
    return Response.json(shared(one), { status: path.endsWith('/approval') ? 200 : 202 })
  }
  const api = createHttpApi({
    origin: '',
    fetch: fetched as typeof fetch,
    pollMs: 1,
    signIn: {
      token: () => 't',
      start: async () => undefined,
      complete: async () => null,
      signOut: () => undefined,
      adopt: async () => true,
      onEnded: () => () => undefined,
      failure: () => null,
    },
  })
  return { api, kept, asked }
}

describe('the deliverables of a shared project, as the interface asks for them', () => {
  it('lists the kinds the server writes, and the deliverables with the newest first', async () => {
    const { api, kept } = server()
    kept.set('d-0', {
      id: 'd-0',
      version: 3,
      status: 'approved',
      createdAt: '2026-11-19T09:00:00Z',
    })
    kept.set('d-1', { id: 'd-1', version: 2, status: 'review', createdAt: '2026-11-20T09:00:00Z' })

    expect(await api.deliverableCatalog('aurora')).toEqual({
      ok: true,
      value: [{ id: 'stato-avanzamento' }],
    })
    const listed = await api.listDeliverables('aurora')
    expect(listed.ok && listed.value.map((one) => one.id)).toEqual(['d-1', 'd-0'])
    expect(await api.deliverableInstructions('aurora', 'stato-avanzamento')).toEqual({
      ok: true,
      value: '',
    })
  })

  it('follows a writing in line until its draft is there to review', async () => {
    const { api } = server()

    const written = await api.startDeliverable('aurora', 'stato-avanzamento', {
      periodo: 'novembre',
    })

    expect(written).toMatchObject({ ok: true, value: { id: 'd-2', status: 'review' } })
  })

  it('approves and changes saying the version the page read', async () => {
    const { api, asked } = server()
    await api.startDeliverable('aurora', 'stato-avanzamento', {})

    const changed = await api.reviseDeliverable('aurora', 'd-2', 'Più breve')
    expect(changed).toMatchObject({ ok: true, value: { status: 'review' } })
    expect(asked.find((one) => one.path.endsWith('/revisions'))?.body).toEqual({
      request: 'Più breve',
      expected: 2,
    })

    expect(await api.approveDeliverable('aurora', 'd-2')).toMatchObject({
      ok: true,
      value: { status: 'approved' },
    })
    expect(asked.find((one) => one.path.endsWith('/approval'))?.body).toEqual({ expected: 4 })
  })

  it('asks again a writing that failed saying the version read, and takes one away', async () => {
    const { api, kept, asked } = server()
    kept.set('d-1', { id: 'd-1', version: 4, status: 'failed', createdAt: '2026-11-20T09:00:00Z' })
    await api.listDeliverables('aurora')

    const again = await api.retryDeliverable?.('aurora', 'd-1')

    // Followed like a first writing: what comes back is the draft, not the line.
    expect(again).toMatchObject({ ok: true, value: { id: 'd-1', status: 'review' } })
    expect(asked.find((one) => one.path.endsWith('/d-1/retry'))).toMatchObject({
      method: 'POST',
      body: { expected: 4 },
    })

    kept.set('d-9', { id: 'd-9', version: 7, status: 'failed', createdAt: '2026-11-20T09:00:00Z' })
    await api.listDeliverables('aurora')
    expect(await api.removeDeliverable?.('aurora', 'd-9')).toEqual({ ok: true, value: null })
    // The version the page read goes with it: an older reading takes nothing away.
    expect(asked.find((one) => one.method === 'DELETE')).toMatchObject({ body: { expected: 7 } })
    expect(kept.has('d-9')).toBe(false)
    expect(await api.removeDeliverable?.('aurora', 'd-9')).toEqual({
      ok: false,
      code: 'deliverable_not_found',
    })
    expect(api.serves?.('aurora', 'retryDeliverable')).toBe(true)
    expect(api.serves?.('aurora', 'removeDeliverable')).toBe(true)
  })

  it('fetches the Word file of an approved deliverable with the name the server gives it', async () => {
    const answers: Response[] = [
      new Response('docx', {
        headers: { 'content-disposition': "attachment; filename*=UTF-8''SAL%20di%20novembre.docx" },
      }),
      Response.json({ error: 'deliverable_not_approved' }, { status: 400 }),
    ]
    const paths: string[] = []
    const api = createHttpApi({
      origin: '',
      fetch: (async (input: RequestInfo | URL) => {
        paths.push(String(input))
        return answers.shift() as Response
      }) as typeof fetch,
      pollMs: 1,
      signIn: {
        token: () => 't',
        start: async () => undefined,
        complete: async () => null,
        signOut: () => undefined,
        adopt: async () => true,
        onEnded: () => () => undefined,
        failure: () => null,
      },
    })
    expect(api.serves?.('p-1', 'deliverableWord')).toBe(true)
    const word = await api.deliverableWord?.('p-1', 'd 1')
    expect(paths).toEqual(['/api/projects/p-1/deliverables/d%201/word'])
    expect(word?.ok && word.value.name).toBe('SAL di novembre.docx')
    expect(word?.ok && (await word.value.file.text())).toBe('docx')
    expect((await api.deliverableWord?.('p-1', 'd 1'))?.ok).toBe(false)
  })

  it('says a conflict when somebody moved first, and why nothing was read when the server refuses', async () => {
    const { api, kept } = server()
    await api.startDeliverable('aurora', 'stato-avanzamento', {})
    // Somebody else changed it meanwhile: the version the page read is no longer the one there.
    const there = kept.get('d-2')
    if (there) there.version += 1

    expect(await api.approveDeliverable('aurora', 'd-2')).toMatchObject({
      ok: false,
      code: 'conflict',
    })
    expect(await api.approveDeliverable('aurora', 'd-9')).toEqual({
      ok: false,
      code: 'deliverable_not_found',
    })
  })
})
