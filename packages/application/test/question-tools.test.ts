import type { Identity, PassageOrigin, SourcesConfig } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  CONSULTATIONS_FOLDER,
  createQuestionTools,
  type DocumentPassage,
  type DocumentSource,
} from '../src/index.ts'

const COLLECTION = '11111111-1111-7111-8111-111111111111'
const OTHER = '22222222-2222-7222-8222-222222222222'
const PAOLA = { id: 'p-1', username: 'paola', email: 'paola@example.test' } as Identity
const LUCIA = { id: 'p-2', username: 'lucia', email: 'lucia@example.test' } as Identity

const passage = (change: Partial<DocumentPassage> = {}): DocumentPassage => ({
  documentId: 'd-1',
  collectionId: COLLECTION,
  title: 'sow.pdf',
  path: '.uploads/SOW/sow.pdf',
  pageFrom: 4,
  pageTo: 5,
  text: 'Le penali sono dello 0,5% per settimana di ritardo.',
  url: 'https://galley.example/documents/d-1?q=penali',
  ...change,
})

function setup(
  options: { galley?: string | null; holders?: Identity[]; found?: DocumentPassage[] } = {},
) {
  const written = new Map<string, string>()
  const searched: Array<{ as: string; collectionId: string; question: string }> = []
  const collectionId = options.galley === undefined ? COLLECTION : options.galley
  const tools = createQuestionTools({
    access: {
      available: () => ['brainy', 'galley'],
      holders: async () => options.holders ?? [PAOLA],
      galley: (person, work) =>
        work({
          search: async (collection: string, question: string) => {
            searched.push({ as: person.id, collectionId: collection, question })
            return options.found ?? [passage()]
          },
        } as DocumentSource),
    },
    projects: { all: async () => [{ id: 'aurora', name: 'Aurora' } as never] },
    projectOf: () => ({ id: 'aurora', name: 'Aurora', folder: '/progetti/aurora', addedAt: '' }),
    settings: {
      load: async () =>
        ({ galley: collectionId === null ? null : { collectionId } }) as SourcesConfig,
    },
    writer: {
      write: async (folder, path, content) => {
        written.set(`${folder}/${path}`, content)
        return 'written'
      },
    },
  })
  const outside = new Map<string, PassageOrigin>()
  const place = { folder: '/viste/domanda-1', outside }
  return { tools, place, outside, written, searched }
}

describe('the tools a question may ask the desk', () => {
  it('searches the documents of the project as who asked, and writes what it finds in the view', async () => {
    const { tools, place, outside, written, searched } = setup()
    const [search] = await tools.for('aurora', PAOLA.id, place)
    expect(search?.name).toBe('search_documents')

    const told = await search?.call({ question: '  quali penali?  ' })

    expect(searched).toEqual([
      { as: PAOLA.id, collectionId: COLLECTION, question: 'quali penali?' },
    ])
    const path = `${CONSULTATIONS_FOLDER}/documenti-1-1.md`
    expect(written.get(`/viste/domanda-1/${path}`)).toBe(
      '# sow.pdf, pp. 4-5\n\nLe penali sono dello 0,5% per settimana di ritardo.\n',
    )
    // Where the passage is, for who then opens the citation: the view will be gone.
    expect(outside.get(path)).toEqual({
      name: 'Galley',
      url: 'https://galley.example/documents/d-1?q=penali',
    })
    // The model is told the file to cite and the text, so that it need not read it again.
    expect(told).toContain(path)
    expect(told).toContain('Le penali sono dello 0,5%')
  })

  it('numbers the files of each search, so that a second one does not overwrite the first', async () => {
    const { tools, place, written } = setup({
      found: [passage(), passage({ documentId: 'd-2', pageFrom: null, pageTo: null, title: '' })],
    })
    const [search] = await tools.for('aurora', PAOLA.id, place)
    await search?.call({ question: 'penali' })
    await search?.call({ question: 'collaudo' })

    expect([...written.keys()].map((path) => path.split('/').at(-1))).toEqual([
      'documenti-1-1.md',
      'documenti-1-2.md',
      'documenti-2-1.md',
      'documenti-2-2.md',
    ])
    // A document with no pages and no title is named by its path.
    expect(written.get(`/viste/domanda-1/${CONSULTATIONS_FOLDER}/documenti-1-2.md`)).toMatch(
      /^# \.uploads\/SOW\/sow\.pdf\n/,
    )
  })

  it('keeps out what is of another collection, whatever the service gave back', async () => {
    const { tools, place, written, outside } = setup({
      found: [passage({ collectionId: OTHER, text: 'Riservato di Borea.' })],
    })
    const [search] = await tools.for('aurora', PAOLA.id, place)

    const told = await search?.call({ question: 'riservato' })

    expect(told).not.toContain('Borea')
    expect(written.size).toBe(0)
    expect(outside.size).toBe(0)
  })

  it('offers no address that is not of the web, and searches nothing for an empty question', async () => {
    const { tools, place, outside, searched } = setup({
      found: [passage({ url: 'javascript:alert(1)' })],
    })
    const [search] = await tools.for('aurora', PAOLA.id, place)
    await search?.call({ question: 'penali' })
    expect(outside.size).toBe(0)

    await search?.call({ question: '   ' })
    await search?.call({})
    expect(searched).toHaveLength(1)
  })

  it('gives no tool to who did not link Galley: nobody reads with a colleague’s sign-in', async () => {
    const { tools, place, searched } = setup({ holders: [LUCIA] })
    expect(await tools.for('aurora', PAOLA.id, place)).toEqual([])
    expect(searched).toEqual([])
  })

  it('gives no tool for a project with no collection of documents, or one it does not know', async () => {
    expect(await setup({ galley: null }).tools.for('aurora', PAOLA.id, setup().place)).toEqual([])
    const { tools, place } = setup()
    expect(await tools.for('borea', PAOLA.id, place)).toEqual([])
  })
})
