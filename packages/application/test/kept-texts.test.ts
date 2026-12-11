import type { Evidence } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  evidenceWithKept,
  filesWithKept,
  keptMails,
  keptMeetings,
  keptTextOf,
  withKeptMeetings,
} from '../src/index.ts'
import { createMemoryTexts } from './support/memory-texts.ts'

const REPORT = '_octo/riunioni/2026-12-02_avvio/report.md'
const MAIL = '_octo/posta/2026-12/2026-12-03_1105_margine.md'
const projectIdOf = (folder: string) => (folder === '/dati/aurora' ? 'aurora' : null)

async function kept() {
  const texts = createMemoryTexts()
  const passage = (text: string, part = 0) => ({ part, pages: null, seconds: null, text })
  await texts.put(
    'aurora',
    {
      kind: 'meeting',
      id: '2026-12-02_avvio',
      title: 'Avvio',
      class: 'interna',
      at: '2026-12-02T00:00:00.000Z',
      url: null,
      path: REPORT,
      meta: {},
    },
    [passage('Deciso il rinvio.')],
  )
  await texts.put(
    'aurora',
    {
      kind: 'meeting',
      id: 'senza-data',
      title: 'Senza data',
      class: 'interna',
      at: null,
      url: null,
      path: '_octo/riunioni/senza-data/report.md',
      meta: {},
    },
    [passage('Nulla.')],
  )
  const mail = {
    kind: 'mail' as const,
    id: MAIL,
    title: 'Margine?',
    class: 'interna' as const,
    at: '2026-12-03T11:05:00.000Z',
    url: null,
    path: MAIL,
    meta: { from: 'a@x.example', to: 'pm@example.test', messageId: '<m-2>', asks: 'yes' },
  }
  await texts.put('aurora', mail, [passage('Qual è il margine?')])
  // Kept before the server held what the page of the day needs: no mail for it.
  await texts.put('aurora', { ...mail, id: 'vecchia', path: 'vecchia.md', meta: { from: 'a' } }, [
    passage('x'),
  ])
  return texts
}

describe('what a server keeps of a project, read in place of its folder', () => {
  it('lays out a kept text to be read, and never what is not a source', async () => {
    const texts = await kept()
    expect(await keptTextOf(texts, 'aurora', REPORT)).toBe('# Avvio\n\nDeciso il rinvio.\n')
    expect(await keptTextOf(texts, 'aurora', 'manca.md')).toBeNull()
    expect(await keptTextOf(texts, 'aurora', '_octo/.riservato/x.md')).toBeNull()
  })

  it('gives the mails of the months asked, and the meetings that have a day', async () => {
    const texts = await kept()
    expect((await keptMails(texts, 'aurora', ['2026-12'])).map((mail) => mail.id)).toEqual([
      '<m-2>',
    ])
    expect(await keptMails(texts, 'aurora', ['2026-11'])).toEqual([])
    const [meeting, ...others] = await keptMeetings(texts, 'aurora')
    expect(others).toEqual([])
    expect(meeting).toMatchObject({
      id: '2026-12-02_avvio',
      started: '2026-12-02T00:00:00.000Z',
      folder: '_octo/riunioni/2026-12-02_avvio',
    })
  })

  it('takes a meeting that has only its transcript, once for a meeting that has both', async () => {
    const texts = await kept()
    const transcript = (folder: string, title: string) =>
      texts.put(
        'aurora',
        {
          kind: 'transcript',
          id: folder,
          title,
          class: 'interna',
          at: `${folder.slice(0, 10)}T00:00:00.000Z`,
          url: null,
          path: `_octo/riunioni/${folder}/transcript.md`,
          meta: {},
        },
        [{ part: 0, pages: null, seconds: null, text: 'PM: va bene.' }],
      )
    await transcript('2026-12-02_avvio', 'Avvio')
    await transcript('2026-12-10_avanzamento', 'Avanzamento')

    const meetings = await keptMeetings(texts, 'aurora')
    expect(meetings.map((meeting) => [meeting.title, meeting.folder])).toEqual([
      ['Avanzamento', '_octo/riunioni/2026-12-10_avanzamento'],
      ['Avvio', '_octo/riunioni/2026-12-02_avvio'],
    ])
  })

  it('lets the folder speak first for a meeting both hold', async () => {
    const texts = await kept()
    const [fromText] = await keptMeetings(texts, 'aurora')
    if (!fromText) throw new Error('no meeting')
    const inFolder = { ...fromText, minutes: 45, started: '2026-12-02T09:00:00.000Z' }
    const later = {
      ...fromText,
      folder: '_octo/riunioni/2026-12-05_sal',
      started: '2026-12-05T00:00:00.000Z',
    }
    expect(withKeptMeetings([inFolder], [fromText, later])).toEqual([later, inFolder])
  })

  it('reads a file and checks an evidence on the kept text only where the folder has none', async () => {
    const texts = await kept()
    const files = filesWithKept(
      { readText: async (_folder, path) => (path === 'wiki/stato.md' ? 'dal file' : null) },
      texts,
      projectIdOf,
    )
    expect(await files.readText('/dati/aurora', 'wiki/stato.md')).toBe('dal file')
    expect(await files.readText('/dati/aurora', REPORT)).toContain('Deciso il rinvio.')
    expect(await files.readText('/altrove', REPORT)).toBeNull()

    const outside: Evidence = { kind: 'outside' }
    const evidence = evidenceWithKept(
      { read: async (_folder, path) => (path === '../x' ? outside : { kind: 'missing' }) },
      texts,
      projectIdOf,
    )
    expect(await evidence.read('/dati/aurora', REPORT)).toMatchObject({ kind: 'found' })
    expect(await evidence.read('/dati/aurora', 'manca.md')).toEqual({ kind: 'missing' })
    expect(await evidence.read('/dati/aurora', '../x')).toBe(outside)
    expect(await evidence.read('/altrove', REPORT)).toEqual({ kind: 'missing' })
  })
})
