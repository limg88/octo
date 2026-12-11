// The readings the pages ask for, made by the worker: the server puts them in line and tells
// their state, the worker reads as who asked. Both are wired here, the same way.

import { randomUUID } from 'node:crypto'
import {
  createRequestedReadings,
  feedingStepOf,
  type ModelRequest,
  type ReadingRequest,
  type RequestedReadings,
  type RunQueue,
  type SharedProjects,
} from '@octo/application'
import { DomainError } from '@octo/domain'
import { createPgModelRequests, type OctoDatabase } from '@octo/persistence'
import type { ServerSources } from './readings.ts'

export function requestedReadingsOf(db: OctoDatabase, queue: RunQueue): RequestedReadings {
  return createRequestedReadings({
    requests: createPgModelRequests(db, 'readings'),
    queue,
    clock: { now: () => new Date() },
    ids: { next: () => randomUUID() },
    report: (error) => console.error(error),
  })
}

/**
 * What makes a reading that was asked: each as who asked it, with the credential that person
 * gave. Without the sources (no main key on the host) nothing is read, and the reading says so.
 */
export function readingsReader(
  sources: Pick<ServerSources, 'readings' | 'linked' | 'trackerNow'> | null,
  projects: Pick<SharedProjects, 'byIds'>,
): (request: ModelRequest, asked: ReadingRequest) => Promise<unknown> {
  return async (request, asked) => {
    if (sources === null) throw new DomainError('not_served')
    const [shared] = await projects.byIds([request.projectId])
    if (!shared) throw new DomainError('access_denied')
    const { readings, linked, trackerNow } = sources
    switch (asked.kind) {
      case 'feed':
        return readings.readNow(shared, asked.feed)
      case 'feeding':
        // The feeds, then Brainy and Galley, as the schedule would.
        return [...(await readings.read(shared)), ...(await linked.read(shared))].map(feedingStepOf)
      case 'linked':
        return (await linked.read(shared)).map(feedingStepOf)
      case 'snapshot':
        return trackerNow.snapshot(shared, request.person)
      case 'refresh':
        return trackerNow.refresh(shared, request.person)
      case 'hours':
        return trackerNow.hours(shared, request.person, asked.period)
    }
  }
}
