import {
  DomainError,
  fromDedicatedChannel,
  mailChannelOf,
  NO_MAIL_CHANNELS,
  neverShared,
  type Project,
} from '@octo/domain'
import type {
  ProjectFiles,
  SharedLink,
  SharedLinks,
  SharingServer,
  SourceSettings,
} from './ports.ts'

export type SharingDeps = {
  links: SharedLinks
  server: SharingServer
  settings: Pick<SourceSettings, 'load'>
  files: Pick<ProjectFiles, 'under' | 'read'>
  /** The SHA-256 of a content, as the register of the server writes it. */
  hash: (content: Uint8Array) => string
}

/** A mail the rules found outside the dedicated channels: proposed, never sent by itself. */
export type ProposedMail = { path: string; subject: string; from: string }

export type SharingView = {
  /** The id of the shared project on the server; null: the project is of this computer only. */
  sharedId: string | null
  /** The mails that wait for the PM to say «Condividi». */
  proposed: ProposedMail[]
}

export type Published = { added: number; changed: number; unchanged: number; files: number }

/**
 * A project of this computer shared on the server. What the computer reads (the mail, the
 * meetings of Verbale, the documents) is published from here through the contract of ingestion.
 * The mail of a dedicated channel goes by itself; any other mail the rules found is proposed and
 * goes only when the PM says so: personal correspondence never leaves the computer.
 */
export type Sharing = {
  view(project: Project): Promise<SharingView>
  /** Makes the shared project, when there is none yet, and publishes what may go. */
  share(project: Project, codes: readonly string[]): Promise<SharingView & { published: Published }>
  /** Publishes what changed; null for a project that is not shared: nothing is sent. */
  publish(project: Project): Promise<Published | null>
  /** Lets one proposed mail go, and publishes it. `project_not_shared` without a shared project. */
  shareMail(project: Project, path: string): Promise<SharingView>
}

const ROOT = ''
/** A mail of the memory is a Markdown file: only those are read to know. */
const MAIL_FILE = /\.md$/i
const decoded = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)

export function createSharing(deps: SharingDeps): Sharing {
  /**
   * The files of the project by how they stand toward the server. A mail is known by what its
   * file is, wherever it lies: one moved out of the mail folder, or left behind by settings that
   * changed, is still a mail. With no settings of the mail, no mail goes by itself.
   */
  async function sorted(project: Project, link: SharedLink | null) {
    const rules = (await deps.settings.load(project.folder)).mail ?? NO_MAIL_CHANNELS
    const allowed = new Set(link?.sharedMail ?? [])
    const going: Array<{ path: string; content: Uint8Array }> = []
    const proposed: ProposedMail[] = []
    for (const path of await deps.files.under(project.folder, ROOT)) {
      if (neverShared(path)) continue
      const content = await deps.files.read(project.folder, path)
      const channel = MAIL_FILE.test(path) ? mailChannelOf(decoded(content)) : null
      if (channel === null || allowed.has(path) || fromDedicatedChannel(channel, rules)) {
        going.push({ path, content })
      } else proposed.push({ path, subject: channel.subject, from: channel.from })
    }
    return { going, proposed }
  }

  async function publishTo(project: Project, link: SharedLink): Promise<Published> {
    const { going } = await sorted(project, link)
    const there = new Map(
      (await deps.server.register(link.sharedId)).map((evidence) => [
        evidence.path,
        evidence.sha256,
      ]),
    )
    // Only what the server does not have as it is here travels.
    const changed = going.filter((file) => there.get(file.path) !== deps.hash(file.content))
    if (changed.length === 0) return { added: 0, changed: 0, unchanged: going.length, files: 0 }
    const outcome = await deps.server.publish(link.sharedId, changed)
    return { ...outcome, unchanged: going.length - changed.length, files: changed.length }
  }

  async function view(project: Project): Promise<SharingView> {
    const link = await deps.links.get(project.id)
    if (link === null) return { sharedId: null, proposed: [] }
    return { sharedId: link.sharedId, proposed: (await sorted(project, link)).proposed }
  }

  return {
    view,

    async share(project, codes) {
      let link = await deps.links.get(project.id)
      if (link === null) {
        link = { sharedId: await deps.server.create(project.name, codes), sharedMail: [] }
        await deps.links.set(project.id, link)
      }
      const published = await publishTo(project, link)
      return { ...(await view(project)), published }
    },

    async publish(project) {
      const link = await deps.links.get(project.id)
      return link === null ? null : publishTo(project, link)
    },

    async shareMail(project, path) {
      const link = await deps.links.get(project.id)
      if (link === null) throw new DomainError('project_not_shared')
      const next = { ...link, sharedMail: [...new Set([...link.sharedMail, path])] }
      await deps.links.set(project.id, next)
      await publishTo(project, next)
      return view(project)
    },
  }
}
