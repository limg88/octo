import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DeskTool } from '@octo/application'
import type { ReadPassage } from '@octo/domain'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { toolsOfRun } from '../../src/openai/desk-run.ts'
import { consultingOnDesk, createLocalDesk, LOCAL_DESK_URL } from '../../src/openai/local-desk.ts'

const toolSaying = (said: string): DeskTool => ({
  name: 'search_brainy',
  description: 'Searches Brainy.',
  input: { type: 'object', properties: {} },
  call: async () => said,
})

describe('the desk of the worker in its own process', () => {
  it('gives a run the tools it was opened with, and none once closed', () => {
    const desk = createLocalDesk()
    const tool = toolSaying('')
    const { access, close } = desk.open([tool])

    expect(access).toMatchObject({ url: LOCAL_DESK_URL, tools: ['search_brainy'] })
    expect(desk.toolsOf(access)).toEqual([tool])
    close()
    expect(desk.toolsOf(access)).toEqual([])
  })

  it('gives nothing to a run with no access, or with the access of another desk', () => {
    const desk = createLocalDesk()
    const { access } = desk.open([toolSaying('')])

    expect(desk.toolsOf(undefined)).toEqual([])
    expect(desk.toolsOf({ ...access, url: 'http://127.0.0.1:4000/mcp' })).toEqual([])
    expect(desk.toolsOf({ ...access, credential: 'di-un-altra-corsa' })).toEqual([])
  })

  it('adds the tools of the desk to those on Postgres, writing in the same register', async () => {
    const desk = createLocalDesk()
    const { access } = desk.open([toolSaying('## brainy/piano.md\n\nIl piano.')])
    const register: ReadPassage[] = []
    const own = toolSaying('')
    const deps = {
      engine: async () => null,
      desk: () => ({ tools: [{ ...own, name: 'search_project_texts' }], register }),
      rules: async () => '',
      localDesk: desk,
    }
    const place = { projectId: 'aurora', reach: { role: 'owner', destination: 'interna' } } as const

    const run = toolsOfRun(deps, place, { access, folder: '/vista' })
    expect(run.tools.map(({ name }) => name)).toEqual(['search_project_texts', 'search_brainy'])
    await run.tools[1]?.call({})
    expect(run.register.map(({ document }) => document)).toEqual(['brainy/piano.md'])
    expect(toolsOfRun(deps, place).tools).toHaveLength(1)
  })
})

describe('a consulting tool as the engine of the server calls it', () => {
  let view: string
  beforeEach(async () => {
    view = await mkdtemp(join(tmpdir(), 'octo-local-desk-'))
  })
  afterEach(() => rm(view, { recursive: true, force: true }))

  it('notes each section it gives under the file it names, to be cited', async () => {
    const register: ReadPassage[] = []
    const tool = consultingOnDesk(
      toolSaying('## brainy/a.md\n\nPrima pagina\nil testo.\n\n## galley/b.pdf.md\n\nSeconda.'),
      view,
      register,
    )

    expect(tool.description).toContain('"##"')
    await tool.call({})
    expect(register).toEqual([
      expect.objectContaining({
        document: 'brainy/a.md',
        path: 'brainy/a.md',
        name: 'Prima pagina',
        text: 'Prima pagina\nil testo.',
      }),
      expect.objectContaining({ document: 'galley/b.pdf.md', text: 'Seconda.' }),
    ])
  })

  it('reads whole, from the view, a text the tool laid there', async () => {
    await mkdir(join(view, 'galley'), { recursive: true })
    await writeFile(join(view, 'galley', 'verbale.md'), 'La trascrizione intera.')
    const register: ReadPassage[] = []
    const tool = consultingOnDesk(
      toolSaying('The transcript is in the file galley/verbale.md (12 kB): read it there.'),
      view,
      register,
    )

    const told = await tool.call({})
    expect(told).toBe('## galley/verbale.md\n\nLa trascrizione intera.')
    expect(register[0]).toMatchObject({ document: 'galley/verbale.md' })
  })

  it('never reads above the view, and gives what the tool said instead', async () => {
    const said = 'The transcript is in the file ../fuori.md (1 kB): read it there.'
    const register: ReadPassage[] = []

    expect(await consultingOnDesk(toolSaying(said), view, register).call({})).toBe(said)
    expect(register).toEqual([])
  })
})
