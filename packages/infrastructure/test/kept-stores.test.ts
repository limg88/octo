import { type KeptDocuments, NO_EVALUATION } from '@octo/application'
import { NEVER_READ, NO_PERSONAL_SOURCES, NO_TODAY_SETTINGS, type Project } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import {
  createKeptPersonalSources,
  createKeptSourceStates,
  createKeptTodayStore,
} from '../src/index.ts'

/** What a database keeps, in memory: one document per project and area. */
function memoryDocuments(): KeptDocuments & { kept: Map<string, unknown> } {
  const kept = new Map<string, unknown>()
  return {
    kept,
    read: async (projectId, area) => kept.get(`${projectId}/${area}`) ?? null,
    write: async (projectId, area, value) => void kept.set(`${projectId}/${area}`, value),
    removeProject: async (projectId) => {
      for (const key of [...kept.keys()]) if (key.startsWith(`${projectId}/`)) kept.delete(key)
    },
  }
}

const AURORA: Project = { id: 'aurora', name: 'Aurora', folder: '/srv/aurora', addedAt: '' }
const projectOf = async (folder: string) => (folder === AURORA.folder ? AURORA : null)

describe('what a person keeps of a project, where the server keeps it', () => {
  it('keeps the page of the day and its judgement, and starts over from what it cannot read', async () => {
    const documents = memoryDocuments()
    const store = createKeptTodayStore(documents, projectOf)
    expect(await store.load(AURORA.folder)).toEqual(NO_TODAY_SETTINGS)
    expect(await store.loadEvaluation(AURORA.folder)).toEqual(NO_EVALUATION)

    const settings = { ...NO_TODAY_SETTINGS, notify: false, mutedKinds: ['meeting' as const] }
    await store.save(AURORA.folder, settings)
    expect(await store.load(AURORA.folder)).toEqual(settings)
    const evaluation = { ...NO_EVALUATION, at: '2026-12-11T09:00:00.000Z', model: 'm' }
    await store.saveEvaluation(AURORA.folder, evaluation)
    expect(await store.loadEvaluation(AURORA.folder)).toEqual(evaluation)

    documents.kept.set('aurora/today.settings', { decisions: 'not a list' })
    expect(await store.load(AURORA.folder)).toEqual(NO_TODAY_SETTINGS)
    // A folder that is no project of this place has nothing kept, and keeps nothing.
    await store.save('/altrove', settings)
    expect(await store.load('/altrove')).toEqual(NO_TODAY_SETTINGS)
  })

  it('keeps the state of each source, and forgets a project', async () => {
    const states = createKeptSourceStates(memoryDocuments())
    expect(await states.get('aurora', 'jira')).toEqual(NEVER_READ)
    const read = { cursor: 'c-1', lastRun: null }
    await states.set('aurora', 'jira', read)
    await states.set('aurora', 'mail', NEVER_READ)
    expect(await states.get('aurora', 'jira')).toEqual(read)
    expect(Object.keys(await states.ofProject('aurora'))).toEqual(['jira', 'mail'])
    await states.removeProject('aurora')
    expect(await states.ofProject('aurora')).toEqual({})
  })

  it('keeps the account a person reads the sources with', async () => {
    const personal = createKeptPersonalSources(memoryDocuments(), projectOf)
    expect(await personal.load(AURORA.folder)).toEqual(NO_PERSONAL_SOURCES)
    const mine = { feeds: { jira: { account: 'pm@example.test' } } }
    await personal.save(AURORA.folder, mine)
    expect(await personal.load(AURORA.folder)).toEqual(mine)
    expect(await personal.load('/altrove')).toEqual(NO_PERSONAL_SOURCES)
  })
})
