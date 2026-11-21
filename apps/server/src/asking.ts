import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createSharedAsk, type RunQueue, type SharedAsk } from '@octo/application'
import type { UsageBudget } from '@octo/domain'
import { createFsEvidenceContents, createFsEvidenceReader } from '@octo/infrastructure'
import {
  createPgAcquisitions,
  createPgAskedQuestions,
  createPgUsageRegister,
  type OctoDatabase,
} from '@octo/persistence'
import { contentsFolderOf, projectFolderOf } from './today.ts'

/** Where the views of the runs and what they compute are kept: beside the projects, never inside. */
export const viewsFolderOf = (dataFolder: string): string => join(dataFolder, 'viste')
export const workFolderOf = (dataFolder: string): string => join(dataFolder, 'lavoro')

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
