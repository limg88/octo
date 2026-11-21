import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createSharedAsk,
  createSharedDeliverables,
  type RunQueue,
  type SharedAsk,
  type SharedDeliverables,
} from '@octo/application'
import type { UsageBudget } from '@octo/domain'
import {
  createFsEvidenceContents,
  createFsEvidenceReader,
  createFsShippedCatalog,
  createWordRenderer,
} from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAskedQuestions,
  createPgSharedRecords,
  createPgUsageRegister,
  type OctoDatabase,
} from '@octo/persistence'
import { contentsFolderOf, projectFolderOf } from './today.ts'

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
): SharedAsk {
  const projectFolder = (projectId: string) => projectFolderOf(dataFolder, projectId)
  return createSharedAsk({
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
    evidence: createFsEvidenceReader(),
    renderer: createWordRenderer(),
    projectFolder: (projectId) => projectFolderOf(dataFolder, projectId),
    clock: { now: () => new Date() },
    ids: { next: () => randomUUID() },
    report: (error) => console.error(error),
  })
}
