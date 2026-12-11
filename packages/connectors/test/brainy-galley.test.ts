import { afterEach, describe, expect, it } from 'vitest'
import { BRAINY_SCOPE, BRAINY_TOOLS, createBrainy, parseBrainyPage } from '../src/brainy/brainy.ts'
import { createGalley, GALLEY_SCOPE, GALLEY_TOOLS, parseGalleyText } from '../src/galley/galley.ts'
import { createLink, type LinkState } from '../src/mcp/link.ts'
import { createMcpSession, McpToolError } from '../src/mcp/session.ts'
import { type FakeBrainy, startFakeBrainy } from './support/fake-brainy.ts'
import { type FakeGalley, startFakeGalley } from './support/fake-galley.ts'
import type { FakeMcp } from './support/fake-mcp.ts'

const open: Array<{ close(): Promise<void> }> = []
afterEach(async () => {
  await Promise.all(open.splice(0).map((one) => one.close()))
})

async function sessionOf(fake: FakeMcp, scope: string, tools: readonly string[]) {
  let state: LinkState = {}
  const link = createLink({
    serverUrl: fake.url,
    redirectUrl: 'http://127.0.0.1:1/back',
    scope,
    store: {
      load: async () => state,
      save: async (next) => {
        state = next
      },
    },
  })
  const sent = await fake.approve(await link.begin())
  await link.finish(sent.code, sent.state)
  const session = createMcpSession({ url: fake.url, tools, link })
  open.push(session, fake)
  return session
}

describe('Brainy as Octo uses it', () => {
  let fake: FakeBrainy
  const brainy = async () => {
    fake = await startFakeBrainy()
    return createBrainy(await sessionOf(fake, BRAINY_SCOPE, BRAINY_TOOLS))
  }

  it('lists workspaces, pages and the options of a collection', async () => {
    const client = await brainy()
    expect(await client.workspaces()).toEqual([
      { id: fake.workspaceId, name: 'Octo', role: 'owner' },
    ])
    const [meetings] = await client.pages({ workspaceId: fake.workspaceId })
    expect(meetings).toMatchObject({ title: 'Meetings', space: false })
    const inside = await client.pages({ parentId: meetings?.id ?? '' })
    expect(inside).toMatchObject([{ id: fake.archiveId, type: 'inline_collection' }])
    const archive = await client.collection(fake.archiveId)
    expect(archive.name).toBe('Logbook 2026')
    expect(archive.properties.find((property) => property.name === 'Project')?.options).toEqual([
      'Aurora',
      'Borea',
      'Colloqui',
    ])
  })

  it('reads every row of a collection, page after page, and only those asked', async () => {
    const client = await brainy()
    for (let index = 0; index < 501; index += 1) {
      fake.addMeeting(fake.archiveId, {
        title: `Riunione ${index}`,
        day: '2026-11-10',
        project: index % 2 === 0 ? 'Aurora' : 'Borea',
      })
    }
    const all = await client.rows(fake.archiveId)
    expect(all).toHaveLength(501)
    expect(fake.calls.filter((call) => call.tool === 'query_collection')).toHaveLength(2)
    expect(all[0]).toMatchObject({ properties: { Name: 'Riunione 0', Project: 'Aurora' } })
    const aurora = await client.rows(fake.archiveId, {
      filters: [{ property: 'Project', operator: 'is', value: 'Aurora' }],
    })
    expect(aurora).toHaveLength(251)
    const last = all.at(-1)?.editedAt ?? ''
    fake.rewrite(all[3]?.id ?? '', 'Nuovo testo')
    const changed = await client.rows(fake.archiveId, { editedAfter: last })
    expect(changed.map((row) => row.id)).toEqual([all[3]?.id])
  })

  it('reads a page with its revision and where it is', async () => {
    const client = await brainy()
    const id = fake.addMeeting(fake.archiveId, {
      title: 'Kickoff',
      day: '2026-11-10',
      body: '## Decisioni\n\n- Si parte.',
      transcript: '**Anna** · 00:01\nBuongiorno.',
    })
    const page = await client.page(id)
    expect(page).toMatchObject({ id, parent: `collection ${fake.archiveId}` })
    expect(page.revision).toBe('0000000000000001')
    expect(page.markdown).toBe('# Kickoff\n\n## Decisioni\n\n- Si parte.\n')
    fake.rewrite(id, 'Altro')
    expect((await client.page(id)).revision).toBe('0000000000000002')
    const [transcript] = await client.pages({ parentId: id })
    expect(transcript?.title).toBe('Transcript: Kickoff')
    expect((await client.page(transcript?.id ?? '')).markdown).toContain('**Anna** · 00:01')
  })

  it('makes the space of a client and its collection, and moves a meeting there', async () => {
    const client = await brainy()
    const id = fake.addMeeting(fake.archiveId, {
      title: 'SAL',
      day: '2026-11-10',
      project: 'Aurora',
    })
    const refused = client.createSpace({
      workspaceId: fake.workspaceId,
      title: 'Aurora',
      group: 'Aurora',
    })
    await expect(refused).rejects.toBeInstanceOf(McpToolError)
    fake.groups.add('Aurora')
    const space = await client.createSpace({
      workspaceId: fake.workspaceId,
      title: 'Aurora',
      group: 'Aurora',
    })
    expect(fake.calls.at(-1)?.args).toMatchObject({
      group: 'Aurora',
      listing: 'private',
      role: 'read',
    })
    expect(await client.spaces(fake.workspaceId)).toEqual([
      { id: space.id, title: 'Aurora', url: space.url },
    ])
    const made = await client.createCollection({
      parentId: space.id,
      title: 'Riunioni',
      like: fake.archiveId,
    })
    await client.moveToCollection(id, made.id)
    expect(fake.collectionOf(id)).toBe(made.id)
    expect((await client.rows(made.id)).map((row) => row.id)).toEqual([id])
  })

  it('searches under a space and says which collection a page found is a row of', async () => {
    const client = await brainy()
    fake.groups.add('Aurora')
    const space = await client.createSpace({
      workspaceId: fake.workspaceId,
      title: 'Aurora',
      group: 'Aurora',
    })
    const made = await client.createCollection({
      parentId: space.id,
      title: 'Aurora',
      like: fake.archiveId,
    })
    const id = fake.addMeeting(made.id, {
      title: 'Kickoff',
      day: '2026-11-10',
      project: 'Aurora',
      body: 'Deciso il collaudo a dicembre.',
      transcript: 'Anna · 00:10\nIl collaudo lo facciamo a dicembre.',
    })
    fake.addMeeting(fake.archiveId, { title: 'Collaudo altrove', day: '2026-11-11' })

    const found = await client.search(space.id, 'quando il collaudo?')

    expect(found).toEqual([
      {
        pageId: id,
        title: 'Kickoff',
        collectionId: made.id,
        url: expect.stringContaining(id),
        snippet: 'Deciso il collaudo a dicembre.',
      },
      {
        pageId: expect.any(String),
        title: 'Transcript: Kickoff',
        collectionId: null,
        url: expect.any(String),
        snippet: expect.stringContaining('Il collaudo lo facciamo'),
      },
    ])
  })

  it('never edits, trashes or deletes: those tools are not among its own', () => {
    expect(
      BRAINY_TOOLS.filter((tool) => /update|delete|trash|append|insert|upload/.test(tool)),
    ).toEqual([])
  })

  it('refuses a page that has not the header of one', () => {
    expect(() => parseBrainyPage('# Solo testo')).toThrow('source_bad_response')
    expect(() => parseBrainyPage('---\nurl: x\n---\n')).toThrow('source_bad_response')
    const noted = parseBrainyPage('<!-- nota -->\n---\npage_id: p1\n---\n\nTesto')
    expect(noted).toMatchObject({ id: 'p1', revision: null, lastEditedAt: null, markdown: 'Testo' })
  })
})

describe('Galley as Octo uses it', () => {
  let fake: FakeGalley
  const galley = async () => {
    fake = await startFakeGalley()
    return createGalley(await sessionOf(fake, GALLEY_SCOPE, GALLEY_TOOLS))
  }

  it('lists the collections and every document of one', async () => {
    const client = await galley()
    const id = fake.put({ path: '.uploads/SOW/sow.pdf', pages: [{ page: 1, text: 'Oggetto' }] })
    fake.put({ path: '.uploads/Note.docx', kind: 'docx', pages: [{ page: null, text: 'Nota' }] })
    expect(await client.collections()).toEqual([
      { id: fake.collectionId, name: 'Aurora', documents: 2 },
    ])
    const documents = await client.documents(fake.collectionId)
    expect(documents.map((document) => document.path)).toEqual([
      '.uploads/Note.docx',
      '.uploads/SOW/sow.pdf',
    ])
    expect(documents[1]).toMatchObject({
      id,
      filename: 'sow.pdf',
      kind: 'pdf',
      pageCount: 1,
      version: 1,
    })
    expect(documents[0]?.pageCount).toBeNull()
  })

  it('starts from a reset, then gives only what changed after the cursor', async () => {
    const client = await galley()
    const id = fake.put({ path: 'a.pdf', pages: [{ page: 1, text: 'Uno' }] })
    const first = await client.changes(fake.collectionId, null)
    expect(first).toMatchObject({ reset: true, changes: [] })
    expect(await client.changes(fake.collectionId, first.cursor)).toMatchObject({
      reset: false,
      changes: [],
    })
    fake.move(id, 'b.pdf')
    const other = fake.put({ path: 'c.pdf', pages: [{ page: 1, text: 'Tre' }] })
    fake.remove(other)
    const next = await client.changes(fake.collectionId, first.cursor)
    expect(next.changes).toEqual([
      { documentId: id, path: 'b.pdf', deleted: false },
      { documentId: other, path: 'c.pdf', deleted: false },
      { documentId: other, path: 'c.pdf', deleted: true },
    ])
    fake.forgetChanges()
    expect((await client.changes(fake.collectionId, next.cursor)).reset).toBe(true)
  })

  it('gives the text of a document divided where its pages start', async () => {
    const client = await galley()
    const id = fake.put({
      path: 'sow.pdf',
      pages: [
        { page: 1, text: '## Oggetto\nFornitura.' },
        { page: 4, text: 'Penali.' },
      ],
    })
    expect(await client.text(id)).toEqual([
      { page: 1, text: '## Oggetto\nFornitura.' },
      { page: 4, text: 'Penali.' },
    ])
    expect(parseGalleyText('# T\n\n- Document: x\n- Path: y\n\nSolo testo\n')).toEqual([
      { page: null, text: 'Solo testo' },
    ])
    expect(parseGalleyText('# T\n\n- Document: x\n\n')).toEqual([])
    expect(() => parseGalleyText({})).toThrow('source_bad_response')
  })

  it('searches one collection and gives each passage with where it is', async () => {
    const client = await galley()
    const id = fake.put({
      path: '.uploads/SOW/sow.pdf',
      pages: [
        { page: 1, text: 'Oggetto della fornitura.' },
        { page: 4, text: 'Le penali sono dello 0,5% per settimana di ritardo.' },
      ],
    })

    const passages = await client.search(fake.collectionId, 'penali ritardo')

    expect(fake.searches).toEqual([{ query: 'penali ritardo', collectionId: fake.collectionId }])
    expect(passages).toEqual([
      {
        documentId: id,
        collectionId: fake.collectionId,
        title: 'sow.pdf',
        path: '.uploads/SOW/sow.pdf',
        pageFrom: 4,
        pageTo: 4,
        text: 'Le penali sono dello 0,5% per settimana di ritardo.',
        url: expect.stringContaining(`/documents/${id}`),
      },
    ])
    expect(await client.search(fake.collectionId, 'inesistente')).toEqual([])
  })

  it('only reads', () => {
    expect(GALLEY_SCOPE).toBe('read')
    expect(GALLEY_TOOLS.every((tool) => /^(list|fetch)_|^search$/.test(tool))).toBe(true)
  })
})
