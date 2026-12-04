// The stage of the demos of Brainy and Galley (A13): a fake Brainy and a fake Galley on this
// computer, the synthetic project «Aurora» in a folder, and the same use cases and adapters the
// server wires, with the links kept sealed in memory in place of the database. No real service
// is called and nothing is installed.
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  createGalleyDocuments,
  createLinkedSources,
  createMeetings,
  createQuestionTools,
  createReadings,
  type LinkedSources,
  type QuestionTools,
  type ServiceLinks,
} from '../../packages/application/src/index.ts'
import {
  type FakeBrainy,
  startFakeBrainy,
} from '../../packages/connectors/test/support/fake-brainy.ts'
import {
  type FakeGalley,
  startFakeGalley,
} from '../../packages/connectors/test/support/fake-galley.ts'
import type {
  Identity,
  Project,
  ServerReading,
  SharedProject,
} from '../../packages/domain/src/index.ts'
import {
  createEnvelopeCipher,
  createFsMemoryWriter,
  createFsProjectFiles,
  createFsSharedReadings,
  createFsSourceSettings,
  createJsonSourceStates,
  createLinkedAccess,
} from '../../packages/infrastructure/src/index.ts'

const person = (id: string, name: string): Identity => ({
  id,
  name,
  username: `${id}@example.test`,
  email: `${id}@example.test`,
  tenant: 'demo',
})
/** Two people who work on Aurora, and one who signed in to Brainy and has no role in it. */
export const PAOLA = person('paola', 'Paola Verdi')
export const LUCIA = person('lucia', 'Lucia Bruno')
export const OLGA = person('olga', 'Olga Altri')
export const SHARED: SharedProject = { id: 'aurora', name: 'Aurora', codes: [] }
/** A fixed id, so that the folder of the kickoff has the same name at every run. */
export const KICKOFF_ID = '0a1b2c3d-0000-7000-8000-000000000001'
export const KICKOFF_FOLDER = '_octo/riunioni/2026-11-10_kickoff-aurora_00000001'

export type Stage = {
  brainy: FakeBrainy
  galley: FakeGalley
  linked: LinkedSources
  /** What a question may ask the desk, as who asked it. */
  questionTools: QuestionTools
  aurora: Project
  /** What the server keeps of the links, as it is written: sealed. */
  kept(): string[]
  /** What the readings published to the register of the evidence, the last first. */
  published: Array<{ source: string; paths: string[] }>
  signIn(service: 'brainy' | 'galley', who: Identity): Promise<void>
  /** Signs Paola in, makes the space «Aurora» and sets the project to read from it. */
  spaceOfAurora(): Promise<string>
  /** The Markdown files under a folder of the project, sorted. */
  under(folder: string): Promise<string[]>
  text(path: string): Promise<string>
  setClock(iso: string): void
  close(): Promise<void>
}

export async function openStage(work: string): Promise<Stage> {
  let now = Date.parse('2026-11-14T10:00:00.000Z')
  const clock = { now: () => new Date(now) }
  const aurora: Project = {
    id: SHARED.id,
    name: 'Aurora',
    folder: join(work, 'Aurora'),
    addedAt: '',
  }
  await mkdir(aurora.folder, { recursive: true })
  const brainy = await startFakeBrainy({ now: clock.now })
  const galley = await startFakeGalley({ now: clock.now, collection: 'Aurora' })
  const cipher = createEnvelopeCipher(randomBytes(32))
  type Kept = { person: Identity; sealed: string; linked: boolean; pending: string | null }
  const rows = new Map<string, Kept>()
  const of = (service: string) =>
    [...rows].filter(([key]) => key.startsWith(`${service}/`)).map(([, kept]) => kept)
  const links: ServiceLinks = {
    load: async (service, personId) => {
      const kept = rows.get(`${service}/${personId}`)
      return kept ? cipher.open(kept.sealed) : null
    },
    save: async (service, who, { state, linked, pending }) => {
      rows.set(`${service}/${who.id}`, { person: who, sealed: cipher.seal(state), linked, pending })
    },
    remove: async (service, personId) => {
      rows.delete(`${service}/${personId}`)
    },
    holders: async (service) =>
      of(service)
        .filter((kept) => kept.linked)
        .map((kept) => kept.person),
    signingIn: async (service, state) =>
      of(service).find((kept) => kept.pending === state)?.person ?? null,
  }
  const settings = createFsSourceSettings()
  const files = createFsProjectFiles()
  const writer = createFsMemoryWriter()
  const readings = createReadings({
    shared: createFsSharedReadings(),
    states: createJsonSourceStates(join(work, 'letture')),
    clock,
    me: () => ({ name: 'server', computer: 'demo' }),
  })
  const logged: ServerReading[] = []
  const published: Stage['published'] = []
  const access = createLinkedAccess({
    links,
    endpoints: { brainy: brainy.url, galley: galley.url },
    returnUrl: (service) => `https://octo.example/links/${service}/callback`,
  })
  const questionTools = createQuestionTools({
    access,
    projects: { all: async () => [SHARED] },
    projectOf: () => aurora,
    settings,
    writer,
    files,
  })
  const linked = createLinkedSources({
    access,
    projects: { all: async () => [SHARED] },
    memberships: {
      of: async (who) => (who.id === OLGA.id ? [] : [{ projectId: SHARED.id, role: 'owner' }]),
    },
    projectOf: () => aurora,
    settings,
    meetingsOf: (_who, source) =>
      createMeetings({ settings, readings, source, files, writer, clock }),
    documentsOf: (_who, source) =>
      createGalleyDocuments({ settings, readings, source, files, writer }),
    log: {
      record: async (_project, reading) => {
        logged.push(reading)
      },
      last: async () => logged.slice(-2),
    },
    files,
    contents: {
      keep: async (_project, content) => ({ sha256: '0'.repeat(64), size: content.length }),
    },
    ingestion: {
      open: async (_project: string, _id: string, { source }: { source: string }) => {
        published.unshift({ source, paths: [] })
      },
      upload: async (_project: string, _id: string, part: { path: string }) => {
        published[0]?.paths.push(part.path)
      },
      confirm: async () => ({ added: 0, changed: 0, unchanged: 0 }),
    } as never,
    clock,
    report: (error) => console.error(error),
  })

  async function signIn(service: 'brainy' | 'galley', who: Identity): Promise<void> {
    const fake = service === 'brainy' ? brainy : galley
    const sent = await fake.approve(await linked.begin(service, who))
    await linked.finish(service, sent.state, sent.code)
  }

  return {
    brainy,
    galley,
    linked,
    questionTools,
    aurora,
    published,
    signIn,
    kept: () => [...rows.values()].map((kept) => kept.sealed),
    async spaceOfAurora() {
      await signIn('brainy', PAOLA)
      brainy.groups.add('Aurora')
      await linked.createSpace(SHARED, PAOLA, {
        workspaceId: brainy.workspaceId,
        title: 'Aurora',
        group: 'Aurora',
        archiveCollectionId: brainy.archiveId,
        project: 'Aurora',
        since: null,
      })
      return (await linked.view(SHARED, PAOLA.id)).brainy?.collectionId ?? ''
    },
    under: async (folder) =>
      (await readdir(join(aurora.folder, folder), { recursive: true }).catch(() => []))
        .map(String)
        .filter((name) => name.endsWith('.md'))
        .sort(),
    text: (path) => readFile(join(aurora.folder, path), 'utf8'),
    setClock(iso) {
      now = Date.parse(iso)
    },
    async close() {
      await brainy.close()
      await galley.close()
    },
  }
}

let steps = 0
/** Says a step of the demo. */
export function step(title: string): void {
  steps += 1
  console.log(`\n${steps}. ${title}`)
}

/** Says what a step proved, or stops the demo when it did not hold. */
export function ok(holds: boolean, what: string): void {
  if (!holds) throw new Error(`NON RIUSCITO: ${what}`)
  console.log(`   OK  ${what}`)
}

export const say = (line: string): void => console.log(`   ${line}`)
