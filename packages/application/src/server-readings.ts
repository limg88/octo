import {
  type Author,
  cleanFeedConfig,
  DomainError,
  type FeedChoices,
  type FeedConfig,
  type FeedConfigs,
  feedScope,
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
  type SourceRun,
} from '@octo/domain'
import type { FeedingStep } from './feeding.ts'
import type { Feeds, FeedView } from './feeds.ts'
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
  SourceName,
  SourceSettings,
} from './ports.ts'

export type ServerReadingsDeps = {
  projects: Pick<SharedProjects, 'all'>
  credentials: SourceCredentials
  memberships: Memberships
  /** What the project says each feed reads, as it is kept: whoever asks. */
  settings: Pick<SourceSettings, 'load'>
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
  /** Whether the project says what the feed reads: without it no credential is asked. */
  configured: boolean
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
  /** What a feed of the project reads, as the person who asks enters its system. */
  feed(shared: SharedProject, person: Identity, feed: string): Promise<FeedView>
  /**
   * Checks what the feed is to read against its system and keeps it for the project, with the
   * credential of who set it. A null secret uses the one the person already gave; a null
   * configuration switches the feed off for everybody.
   */
  saveFeed(
    shared: SharedProject,
    person: Identity,
    feed: string,
    config: FeedConfig | null,
    secret: string | null,
  ): Promise<FeedView>
  /** What the credential sees in the system, to pick from. Nothing is kept. */
  choices(
    shared: SharedProject,
    person: Identity,
    feed: string,
    config: FeedConfig,
    secret: string | null,
  ): Promise<FeedChoices>
  /** Reads one feed now, as the schedule would; `secret_missing` when nobody gave a credential. */
  readNow(shared: SharedProject, feed: string): Promise<SourceRun>
  /** Reads every feed of a project that somebody can read. */
  read(shared: SharedProject): Promise<ServerReading[]>
  /** Reads every project: what the schedule runs. A project that fails does not stop the others. */
  readAll(): Promise<ServerReading[]>
}

/** The source of the desktop each reading of the server stands for: Brainy holds the meetings. */
const SOURCE_OF: Readonly<Record<ServerReading['feed'], SourceName>> = {
  jira: 'jira',
  ado: 'ado',
  confluence: 'confluence',
  brainy: 'meetings',
  galley: 'documents',
}

/** A reading of the server as a step of «Leggi ora»: which source, and how its reading went. */
export function feedingStepOf(reading: ServerReading): FeedingStep {
  const { at, written, unchanged, error } = reading
  return { source: SOURCE_OF[reading.feed], run: { at, written, unchanged, error }, error: null }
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
      const stored = await deps.settings.load(project.folder)
      const views: ServerFeedView[] = []
      for (const feed of SERVER_FEEDS) {
        const holders = await deps.credentials.holders(project.id, feed)
        views.push({
          feed,
          configured: stored[feed] !== null,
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

    feed: (shared, person, name) =>
      deps.feedsOf(person).view(deps.projectOf(shared), serverFeed(name)),

    async saveFeed(shared, person, name, config, secret) {
      const project = deps.projectOf(shared)
      const feed = serverFeed(name)
      const feeds = deps.feedsOf(person)
      if (config === null) {
        await feeds.save(project, feed, null, null)
        // A feed switched off is read by nobody: every credential given for it is forgotten.
        for (const holder of await deps.credentials.holders(project.id, feed)) {
          await deps.credentials.remove(project.id, feed, holder.id)
        }
        return feeds.view(project, feed)
      }
      const before = (await deps.settings.load(project.folder))[feed]
      // The request was read against the fields of this feed before it came here.
      const saved = await feeds.save(project, feed, config as FeedConfigs[ServerFeed], secret)
      // The account typed is of the person, not of the project: kept with their credential.
      const entered = 'email' in config ? config.email.trim() : ''
      const kept = await deps.credentials.get(project.id, feed, person.id)
      if (kept !== null) {
        const account = entered === '' || entered === person.email ? null : entered
        await deps.credentials.set(project.id, feed, person, kept, account)
      }
      // A credential was given for what the feed read then. When that changes, the server reads
      // only as who named the new perimeter: the others give theirs again, having seen it.
      const scopeBefore = before === null ? null : feedScope(feed, before)
      if (saved.config !== null && scopeBefore !== feedScope(feed, saved.config)) {
        for (const holder of await deps.credentials.holders(project.id, feed)) {
          if (holder.id !== person.id) await deps.credentials.remove(project.id, feed, holder.id)
        }
      }
      return feeds.view(project, feed)
    },

    choices: (shared, person, name, config, secret) =>
      deps.feedsOf(person).choices(deps.projectOf(shared), serverFeed(name), config, secret),

    async readNow(shared, name) {
      const project = deps.projectOf(shared)
      const feed = serverFeed(name)
      if ((await deps.settings.load(project.folder))[feed] === null) {
        throw new DomainError('source_not_configured', feed)
      }
      const reading = await readFeed(project, feed)
      if (reading === null) throw new DomainError('secret_missing', feed)
      const { at, written, unchanged, error } = reading
      return { at, written, unchanged, error }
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
