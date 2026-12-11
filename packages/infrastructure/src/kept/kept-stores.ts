// What one owner keeps of a project, written where the owner's documents are kept (on the server:
// the database) instead of the data folder of an app. Read with the same rules as the files.

import type { KeptDocuments, SourceStates, TodayStore } from '@octo/application'
import { NEVER_READ, NO_PERSONAL_SOURCES, NO_TODAY_SETTINGS } from '@octo/domain'
import { todayEvaluationOf, todaySettingsOf } from '../fs/fs-today.ts'
import type { ProjectOfFolder } from '../fs/personal-files.ts'
import {
  type PersonalSourcesStore,
  personalSourcesOf,
  sourceStatesOf,
} from '../fs/project-files.ts'

/** The areas of the documents, one per store. */
const AREAS = {
  today: 'today.settings',
  evaluation: 'today.evaluation',
  states: 'sources.states',
  personal: 'sources.personal',
} as const

/** The page of the day of one person: a folder that is no project of this place keeps nothing. */
export function createKeptTodayStore(
  documents: KeptDocuments,
  projectOf: ProjectOfFolder,
): TodayStore {
  const idOf = async (folder: string) => (await projectOf(folder))?.id ?? null
  return {
    async load(projectFolder) {
      const id = await idOf(projectFolder)
      return id === null
        ? NO_TODAY_SETTINGS
        : todaySettingsOf(await documents.read(id, AREAS.today))
    },
    async save(projectFolder, settings) {
      const id = await idOf(projectFolder)
      if (id !== null) await documents.write(id, AREAS.today, settings)
    },
    async loadEvaluation(projectFolder) {
      const id = await idOf(projectFolder)
      return todayEvaluationOf(id === null ? null : await documents.read(id, AREAS.evaluation))
    },
    async saveEvaluation(projectFolder, evaluation) {
      const id = await idOf(projectFolder)
      if (id !== null) await documents.write(id, AREAS.evaluation, evaluation)
    },
  }
}

/** Cursors and last readings of the sources of each project. */
export function createKeptSourceStates(documents: KeptDocuments): SourceStates {
  const all = async (projectId: string) =>
    sourceStatesOf(await documents.read(projectId, AREAS.states))
  return {
    get: async (projectId, source) => (await all(projectId))[source] ?? NEVER_READ,
    ofProject: all,
    async set(projectId, source, state) {
      await documents.write(projectId, AREAS.states, { ...(await all(projectId)), [source]: state })
    },
    removeProject: (projectId) => documents.removeProject(projectId),
  }
}

/** The account each source is read with by one person. */
export function createKeptPersonalSources(
  documents: KeptDocuments,
  projectOf: ProjectOfFolder,
): PersonalSourcesStore {
  const idOf = async (folder: string) => (await projectOf(folder))?.id ?? null
  return {
    async load(projectFolder) {
      const id = await idOf(projectFolder)
      return id === null
        ? NO_PERSONAL_SOURCES
        : personalSourcesOf(await documents.read(id, AREAS.personal))
    },
    async save(projectFolder, personal) {
      const id = await idOf(projectFolder)
      if (id !== null) await documents.write(id, AREAS.personal, personal)
    },
  }
}
