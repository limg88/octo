import {
  type Author,
  cleanFeedConfig,
  DomainError,
  type Identity,
  isServerFeed,
  membershipsAllowing,
  nextHolderMayRead,
  type Project,
  readingOutcomeOf,
  SERVER_FEEDS,
  type ServerFeed,
  type ServerReading,
  type SharedProject,
} from '@octo/domain'
import type { Feeds } from './feeds.ts'
import type { Ingestion } from './ingestion.ts'
import type {
  Clock,
  EvidenceContents,
  FeedReader,
  Memberships,
  ProjectFiles,
  ReadingLog,
  SharedProjects,
  SourceCredentials,
} from './ports.ts'

export type ServerReadingsDeps = {
  projects: Pick<SharedProjects, 'all'>
  credentials: SourceCredentials
  memberships: Memberships
  /** The feeds as a person reads them: with that person's credentials and nobody else's. */
  feedsOf: (person: Identity) => Feeds
  /** A shared project as the readings see it: with its folder on the server. */
  projectOf: (shared: SharedProject) => Project
  log: ReadingLog
  reader: Pick<FeedReader, 'check'>
  files: Pick<ProjectFiles, 'under' | 'read'>
  contents: Pick<EvidenceContents, 'keep'>
  ingestion: Pick<Ingestion, 'open' | 'upload' | 'confirm'>
  clock: Clock
  /**
   * What else a reading that went well brings, read as the same person: the tracker as it is
   * now, for the dashboard. A failure here is told and does not undo the reading.
   */
  afterReading?: (project: Project, person: Identity, feed: ServerFeed) => Promise<void>
  /** Told what stopped the readings of a project: ours to look at. */
  report?: (error: unknown) => void
}

/** A feed of a project as the page of who works on it shows it. */
export type ServerFeedView = {
  feed: ServerFeed
  /** Whether who asks gave a credential for it. The credential itself is never shown. */
  mine: boolean
  /** Who gave one, by name: who the server can read the feed as. */
  holders: string[]
  last: ServerReading | null
}

/**
 * The readings the server makes by itself, with nobody's computer on. Each person gives their
 * own credential for a feed of a project; the server reads as the first of them who can, and
 * who comes after goes on from where the reading stopped. What a reading wrote enters the
 * register of the evidence. A person who lost their role loses their credentials too.
 */
export type ServerReadings = {
  view(shared: SharedProject, personId: string): Promise<ServerFeedView[]>
  /** Checks the credential against the system and keeps it; `source_not_configured` without a feed. */
  keepCredential(
    shared: SharedProject,
    person: Identity,
    feed: string,
    secret: string,
    /** The name the person enters the system with, when it is not their own address. */
    account?: string | null,
  ): Promise<void>
  forgetCredential(shared: SharedProject, personId: string, feed: string): Promise<void>
  /** Reads every feed of a project that somebody can read. */
  read(shared: SharedProject): Promise<ServerReading[]>
  /** Reads every project: what the schedule runs. A project that fails does not stop the others. */
  readAll(): Promise<ServerReading[]>
}

const ACTION = 'project.work'
const authorOf = (person: Identity): Author => ({ id: person.id, name: person.name })

export function createServerReadings(deps: ServerReadingsDeps): ServerReadings {
  const serverFeed = (feed: string): ServerFeed => {
    if (!isServerFeed(feed)) throw new DomainError('source_not_configured', feed)
    return feed
  }

  async function configured(project: Project, person: Identity): Promise<ServerFeed[]> {
    const names = await deps.feedsOf(person).configured(project)
    return SERVER_FEEDS.filter((feed) => names.includes(feed))
  }

  /** What a reading left in the folder of the feed enters the register, each file at its revision. */
  async function publish(project: Project, feed: ServerFeed, folder: string): Promise<void> {
    const paths = await deps.files.under(project.folder, folder)
    if (paths.length === 0) return
    const id = `${feed}-${deps.clock.now().toISOString()}`
    await deps.ingestion.open(project.id, id, { source: feed, mode: 'partial' })
    const parts = []
    for (const path of paths) {
      const content = await deps.files.read(project.folder, path)
      const { sha256 } = await deps.contents.keep(project.id, content)
      await deps.ingestion.upload(project.id, id, { path, sha256 }, content)
      parts.push({ path, sha256 })
    }
    await deps.ingestion.confirm(project.id, id, parts)
  }

  /** Reads a feed as the first of its holders who can; a holder with no role left is forgotten. */
  async function readFeed(project: Project, feed: ServerFeed): Promise<ServerReading | null> {
    let last: ServerReading | null = null
    for (const person of await deps.credentials.holders(project.id, feed)) {
      const allowed = membershipsAllowing(await deps.memberships.of(person), ACTION)
      if (!allowed.some((membership) => membership.projectId === project.id)) {
        await deps.credentials.remove(project.id, feed, person.id)
        continue
      }
      const feeds = deps.feedsOf(person)
      const run = await feeds.sync(project, feed)
      const outcome = readingOutcomeOf(run)
      last = {
        feed,
        at: run.at,
        outcome,
        written: run.written,
        unchanged: run.unchanged,
        by: authorOf(person),
        error: run.error,
      }
      await deps.log.record(project.id, last)
      if (run.error === null) {
        const folder = (await feeds.view(project, feed)).config?.targetFolder
        if (folder) await publish(project, feed, folder)
        await deps
          .afterReading?.(project, person, feed)
          ?.catch((error: unknown) => deps.report?.(error))
      }
      if (!nextHolderMayRead(outcome)) break
    }
    return last
  }

  async function read(shared: SharedProject): Promise<ServerReading[]> {
    const project = deps.projectOf(shared)
    const done: ServerReading[] = []
    for (const feed of SERVER_FEEDS) {
      const [first] = await deps.credentials.holders(project.id, feed)
      if (!first || !(await configured(project, first)).includes(feed)) continue
      const reading = await readFeed(project, feed)
      if (reading) done.push(reading)
    }
    return done
  }

  return {
    async view(shared, personId) {
      const project = deps.projectOf(shared)
      const last = new Map(
        (await deps.log.last(project.id)).map((reading) => [reading.feed, reading]),
      )
      const views: ServerFeedView[] = []
      for (const feed of SERVER_FEEDS) {
        const holders = await deps.credentials.holders(project.id, feed)
        views.push({
          feed,
          mine: holders.some((holder) => holder.id === personId),
          holders: holders.map((holder) => holder.name),
          last: last.get(feed) ?? null,
        })
      }
      return views
    },

    async keepCredential(shared, person, name, secret, account) {
      const project = deps.projectOf(shared)
      const feed = serverFeed(name)
      const { config } = await deps.feedsOf(person).view(project, feed)
      if (config === null) throw new DomainError('source_not_configured', feed)
      const credential = secret.trim()
      if (credential === '') throw new DomainError('secret_missing', feed)
      const entered = account?.trim() || null
      // Nothing is kept until the system accepts the credential for what the feed names.
      const mine = entered !== null && 'email' in config ? { ...config, email: entered } : config
      await deps.reader.check(feed, cleanFeedConfig(feed, mine), credential)
      await deps.credentials.set(project.id, feed, person, credential, entered)
    },

    async forgetCredential(shared, personId, feed) {
      await deps.credentials.remove(shared.id, serverFeed(feed), personId)
    },

    read,

    async readAll() {
      const done: ServerReading[] = []
      for (const shared of await deps.projects.all()) {
        try {
          done.push(...(await read(shared)))
        } catch (error) {
          deps.report?.(error)
        }
      }
      return done
    },
  }
}
