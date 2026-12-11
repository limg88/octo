import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createSharedAsk,
  createSharedDeliverables,
  createSharedPoints,
  type MeetingReader,
  type OriginalStore,
  type RunQueue,
  type SharedAsk,
  type SharedDeliverables,
  type TodayJudge,
} from '@octo/application'
import type { UsageBudget } from '@octo/domain'
import {
  createFsEvidenceContents,
  createFsEvidenceReader,
  createFsGlossaryStore,
  createFsProjectProjection,
  createFsShippedCatalog,
  createWordRenderer,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAskedQuestions,
  createPgCompanyRecords,
  createPgCredentialHeld,
  createPgKeptDocuments,
  createPgModelRequests,
  createPgProjectTexts,
  createPgSharedProjects,
  createPgSharedRecords,
  createPgUsageRegister,
  type OctoDatabase,
} from '@octo/persistence'
import { createSharedAdvice, type SharedAdvice } from './advice.ts'
import {
  contentsFolderOf,
  createSectionsOnServer,
  projectFolderOf,
  type SectionsOnServer,
} from './today.ts'

/** Where the views of the runs are kept: beside the projects, never inside one. */
export const viewsFolderOf = (dataFolder: string): string => join(dataFolder, 'viste')

/**
 * «Chiedi» on the shared projects, wired the same way for the server that takes the questions
 * and for the worker that answers them: one database, one data folder, one budget.
 */
export function sharedAskOf(
  db: OctoDatabase,
  dataFolder: string,
  budget: UsageBudget,
  queue: RunQueue,
  originals: Pick<OriginalStore, 'get'> | null = null,
): SharedAsk {
  const projectFolder = (projectId: string) => projectFolderOf(dataFolder, projectId)
  return createSharedAsk({
    originals,
    asked: createPgAskedQuestions(db),
    usage: createPgUsageRegister(db),
    budget,
    queue,
    acquisitions: createPgAcquisitions(db),
    contents: createFsEvidenceContents({
      projectFolder,
      contentsFolder: (projectId) => contentsFolderOf(dataFolder, projectId),
    }),
    evidence: createFsEvidenceReader(),
    texts: createPgProjectTexts(db),
    projectFolder,
    clock: { now: () => new Date() },
    ids: { next: () => randomUUID() },
    report: (error) => console.error(error),
  })
}

/** Where the kinds of deliverable Octo ships are, in the sources and in the images built from them. */
export const SHIPPED_CATALOG = fileURLToPath(
  new URL('../../desktop/resources/catalogo', import.meta.url),
)

/** The deliverables of the shared projects, wired the same way for the server and for the worker. */
export function sharedDeliverablesOf(
  db: OctoDatabase,
  dataFolder: string,
  budget: UsageBudget,
  queue: RunQueue,
  catalogFolder: string = SHIPPED_CATALOG,
): SharedDeliverables {
  return createSharedDeliverables({
    shipped: createFsShippedCatalog(catalogFolder),
    records: createPgSharedRecords(db),
    usage: createPgUsageRegister(db),
    budget,
    queue,
    acquisitions: createPgAcquisitions(db),
    texts: createPgProjectTexts(db),
    evidence: createFsEvidenceReader(),
    renderer: createWordRenderer(),
    projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
    clock: { now: () => new Date() },
    ids: { next: () => randomUUID() },
    report: (error) => console.error(error),
  })
}

/** What Claude is asked beside the dashboard, wired the same way for the server and the worker. */
export function sharedAdviceOf(
  db: OctoDatabase,
  dataFolder: string,
  budget: UsageBudget,
  queue: RunQueue,
  sections: SectionsOnServer,
  sectionsWith: (judge: TodayJudge, reader?: Pick<MeetingReader, 'closing'>) => SectionsOnServer,
): SharedAdvice {
  return createSharedAdvice({
    requests: createPgModelRequests(db),
    usage: createPgUsageRegister(db),
    budget,
    queue,
    projects: createPgSharedProjects(db),
    register: (projectId) => createPgAcquisitions(db).register(projectId),
    sections,
    sectionsWith,
    projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
    glossaryStore: createFsGlossaryStore(),
    clock: { now: () => new Date() },
    ids: { next: () => randomUUID() },
    report: (error) => console.error(error),
  })
}

/**
 * The open points and the sections computed from the folder of a project, wired the same way for
 * the server that shows them and for the worker that gives their numbers to Claude.
 */
export function sectionsOf(db: OctoDatabase, dataFolder: string) {
  const clock = { now: () => new Date() }
  const points = createSharedPoints({
    records: createPgSharedRecords(db),
    projection: createFsProjectProjection((projectId) => projectFolderOf(dataFolder, projectId)),
    clock,
  })
  /** The sections as they are shown; with a judge, as a run in line asks Claude through them. */
  const sectionsWith = (judge?: TodayJudge, reader?: Pick<MeetingReader, 'closing'>) =>
    createSectionsOnServer(
      dataFolder,
      clock.now,
      async (projectId) => (await points.view(projectId)).register,
      createPgCompanyRecords(db),
      judge,
      { points, ...(reader ? { reader } : {}) },
      createPgCredentialHeld(db),
      createPgProjectTexts(db),
      (owner) => createPgKeptDocuments(db, owner),
    )
  return { points, sections: sectionsWith(), sectionsWith }
}
