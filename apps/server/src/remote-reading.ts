import { createHash } from 'node:crypto'
import type { ProjectOrder } from '@octo/application'
import { COMPANY_SOURCE, type CodeEconomics } from '@octo/domain'
import type { CompanyReader } from '@octo/infrastructure'

/** The server as the remote reader reaches it: outbound only, with its own key. */
export type PublishingServer = {
  projects(): Promise<Array<{ id: string; codes: readonly string[] }>>
  owners(projectId: string, owners: readonly string[]): Promise<void>
  economics(projectId: string, period: string, codes: readonly CodeEconomics[]): Promise<void>
  orders(projectId: string, orders: readonly ProjectOrder[]): Promise<void>
  timesheets(
    projectId: string,
    month: string,
    rows: readonly unknown[],
    whole: boolean,
  ): Promise<void>
  /** The three steps of the contract of ingestion, for one project. */
  open(
    projectId: string,
    id: string,
    input: { source: string; mode: string; period: string },
  ): Promise<void>
  upload(
    projectId: string,
    id: string,
    part: { path: string; sha256: string },
    content: Uint8Array,
  ): Promise<void>
  confirm(
    projectId: string,
    id: string,
    parts: ReadonlyArray<{ path: string; sha256: string }>,
  ): Promise<void>
}

/** How the reading of a project ended. */
export type RemoteOutcome = {
  projectId: string
  /** `published`; `no_owner`: the warehouse names nobody for its codes; `failed`: see `error`. */
  outcome: 'published' | 'no_owner' | 'failed'
  files: number
  error?: string
}

const SOURCE = COMPANY_SOURCE

/** A month as the period of its days. */
function monthPeriod(month: string): { from: string; to: string } {
  const [year = 0, number = 1] = month.split('-').map(Number)
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

const ID_CHARS = 16
const sha256 = (content: Uint8Array | string): string =>
  createHash('sha256').update(content).digest('hex')

/**
 * Reads the company system for every project of the server and publishes what it finds: who owns
 * each project, the files of the period and its economics. A period is published whole or not at
 * all: its files are confirmed only once all are sent, and its economics only after that. What
 * breaks half way leaves what was published before; a new attempt sends the same acquisition
 * again, and nothing is doubled. A project that fails does not stop the others.
 */
export async function publishCompany(
  server: PublishingServer,
  warehouse: CompanyReader,
  period: string,
  /** The months whose timesheets are published, each whole; none: only files and figures. */
  months: readonly string[] = [],
): Promise<RemoteOutcome[]> {
  async function publish(project: {
    id: string
    codes: readonly string[]
  }): Promise<RemoteOutcome> {
    const managers = await warehouse.managers(project.codes)
    const owners = [...new Set(managers.map((manager) => manager.email))]
    await server.owners(project.id, owners)
    const [owner] = owners
    if (owner === undefined) return { projectId: project.id, outcome: 'no_owner', files: 0 }
    // Everything is read before anything is sent: a warehouse that stops answering sends nothing.
    const codes = managers.filter((manager) => manager.email === owner).map((one) => one.code)
    const economics = await warehouse.economics(codes, owner)
    const files = (await warehouse.files(codes, owner)).map((file) => {
      const content = new TextEncoder().encode(file.content)
      return { part: { path: file.path, sha256: sha256(content) }, content }
    })
    const parts = files.map((file) => file.part)
    // The acquisition is named by what it holds: the same reading sent again is the same one.
    const id = `${SOURCE}-${period}-${sha256(JSON.stringify(parts)).slice(0, ID_CHARS)}`
    await server.open(project.id, id, { source: SOURCE, mode: 'partial', period })
    for (const file of files) await server.upload(project.id, id, file.part, file.content)
    await server.confirm(project.id, id, parts)
    await server.economics(project.id, period, economics)
    // What «Commessa» is computed from: the orders with their books, and the timesheets month by
    // month with what each row cost. They go to the database of the server, never to a folder.
    await server.orders(project.id, await warehouse.orders(codes, owner))
    for (const month of months) {
      const rows = await warehouse.timesheets(codes, owner, monthPeriod(month))
      // The month that runs is not over: it is published, and not said to be whole.
      await server.timesheets(project.id, month, rows, month < period)
    }
    return { projectId: project.id, outcome: 'published', files: files.length }
  }

  const outcomes: RemoteOutcome[] = []
  for (const project of await server.projects()) {
    if (project.codes.length === 0) continue
    try {
      outcomes.push(await publish(project))
    } catch (error) {
      const said = error instanceof Error ? error.message : String(error)
      outcomes.push({ projectId: project.id, outcome: 'failed', files: 0, error: said })
    }
  }
  return outcomes
}

/** The server over HTTP. A refusal is an error that carries the server's code. */
export function createHttpPublishingServer(
  origin: string,
  key: string,
  send: typeof fetch = fetch,
): PublishingServer {
  async function call<T>(method: string, path: string, body?: Uint8Array | object): Promise<T> {
    const binary = body instanceof Uint8Array
    const response = await send(`${origin}/publisher/projects${path}`, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        ...(body === undefined
          ? {}
          : { 'content-type': binary ? 'application/octet-stream' : 'application/json' }),
      },
      ...(body === undefined
        ? {}
        : { body: binary ? (body as RequestInit['body'] & Uint8Array) : JSON.stringify(body) }),
    })
    const answer = (await response.json().catch(() => null)) as { error?: string } | null
    if (!response.ok) throw new Error(`the server refused: ${answer?.error ?? response.status}`)
    return answer as T
  }
  const of = (projectId: string, rest: string): string => `/${encodeURIComponent(projectId)}${rest}`
  const acquisition = (projectId: string, id: string): string =>
    of(projectId, `/acquisitions/${encodeURIComponent(id)}`)

  return {
    projects: () => call('GET', ''),
    async owners(projectId, owners) {
      await call('PUT', of(projectId, '/owners'), { owners })
    },
    async orders(projectId, orders) {
      await call('PUT', of(projectId, '/orders'), { orders })
    },
    async timesheets(projectId, month, rows, whole) {
      await call('PUT', of(projectId, `/timesheets/${encodeURIComponent(month)}`), { rows, whole })
    },
    async economics(projectId, period, codes) {
      await call('PUT', of(projectId, `/economics/${encodeURIComponent(period)}`), { codes })
    },
    async open(projectId, id, input) {
      await call('PUT', acquisition(projectId, id), input)
    },
    async upload(projectId, id, part, content) {
      const query = new URLSearchParams(part)
      await call('PUT', `${acquisition(projectId, id)}/parts?${query}`, content)
    },
    async confirm(projectId, id, parts) {
      await call('POST', `${acquisition(projectId, id)}/confirm`, { parts })
    },
  }
}
