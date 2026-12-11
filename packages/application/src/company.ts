import {
  type Author,
  type CodeEconomics,
  type Delegation,
  DomainError,
  delegateAddress,
  type Identity,
  indicatorsOf,
  isPeriod,
  type ProjectIndicators,
  parseTimesheetExport,
  type SharedProject,
  signInAddressOf,
  slugOf,
} from '@octo/domain'
import type {
  Clock,
  CompanyPublications,
  CompanyRecords,
  Delegations,
  ProjectOrder,
  SharedProjects,
} from './ports.ts'

export type CompanyDeps = {
  projects: Pick<SharedProjects, 'all'>
  records: CompanyRecords
  delegations: Delegations
  clock: Clock
  /** A few random characters: two projects of the same name get different ids. */
  suffix: () => string
}

/**
 * What the company system and its people say of the shared projects: who owns them, what their
 * codes are worth, which unit they are of, and who their owners let work on them.
 */
export type Company = {
  /** The indicators of a project, computed by the code from what was last published. */
  indicators(projectId: string): Promise<ProjectIndicators>
  /** Says which business unit the project is of; empty: of none. */
  nameUnit(projectId: string, unit: string): Promise<void>
  delegations(projectId: string): Promise<Delegation[]>
  /** `delegation_invalid` for what is not an address, and for the owner's own. */
  delegate(projectId: string, owner: Identity, to: string): Promise<Delegation[]>
  takeBack(projectId: string, delegate: string): Promise<Delegation[]>
  /**
   * Makes a shared project of who asks. They own it until the company system says who manages
   * its codes: then the owners are those, whoever made it. `shared_project_invalid` for no name
   * or no code; `project_code_taken` for a code another shared project has.
   */
  createProject(person: Identity, name: string, codes: readonly string[]): Promise<SharedProject>
  /**
   * Puts these codes in place of those of a project. `shared_project_invalid` for no code or one
   * that is not a project code; `project_code_taken` for a code of another project.
   */
  setCodes(projectId: string, codes: readonly string[]): Promise<string[]>
  /** When the remote reader last published each thing of the project. */
  publications(projectId: string): Promise<CompanyPublications>
  /** For the remote reader: the projects and their codes, and nothing else of them. */
  toPublish(): Promise<Array<Pick<SharedProject, 'id' | 'codes'>>>
  /** For the remote reader: who manages the codes of a project now. */
  publishOwners(projectId: string, owners: readonly string[]): Promise<void>
  /** For the remote reader: the timesheets of a month, costs included; never kept in a folder. */
  publishTimesheets(
    projectId: string,
    month: string,
    rows: readonly unknown[],
    whole: boolean,
  ): Promise<void>
  /** For the remote reader: the orders of the codes with their books. */
  publishOrders(projectId: string, orders: readonly ProjectOrder[]): Promise<void>
  /** For the remote reader: the economics of a period; `publication_invalid` for what is not. */
  publishEconomics(
    projectId: string,
    period: string,
    codes: readonly CodeEconomics[],
  ): Promise<void>
}

const MAX_UNIT_CHARS = 80
const MAX_NAME_CHARS = 120
const PROJECT_CODE = /^PRJ\d{6}$/
const isProjectCode = (code: string): boolean => PROJECT_CODE.test(code)
/** The codes as the company system writes them, each once; null for none or one that is not a code. */
function projectCodesOf(codes: readonly string[]): string[] | null {
  const listed = [...new Set(codes.map((code) => code.trim().toUpperCase()))]
  return listed.length > 0 && listed.every(isProjectCode) ? listed : null
}
const authorOf = (person: Identity): Author => ({ id: person.id, name: person.name })

export function createCompany(deps: CompanyDeps): Company {
  return {
    async indicators(projectId) {
      const { codes, published } = await deps.records.economics(projectId)
      return indicatorsOf(codes, published)
    },

    async nameUnit(projectId, unit) {
      const named = unit.trim().slice(0, MAX_UNIT_CHARS)
      await deps.records.setUnit(projectId, named === '' ? null : named)
    },

    delegations: (projectId) => deps.delegations.of(projectId),

    async delegate(projectId, owner, to) {
      const delegate = delegateAddress(to)
      const address = signInAddressOf(owner)
      if (delegate === null || address === null || delegate === address) {
        throw new DomainError('delegation_invalid')
      }
      await deps.delegations.give(projectId, {
        delegate,
        by: { ...authorOf(owner), address },
        at: deps.clock.now().toISOString(),
      })
      return deps.delegations.of(projectId)
    },

    async takeBack(projectId, delegate) {
      await deps.delegations.takeBack(projectId, delegateAddress(delegate) ?? delegate)
      return deps.delegations.of(projectId)
    },

    async createProject(person, name, codes) {
      const named = name.trim().slice(0, MAX_NAME_CHARS)
      const owner = signInAddressOf(person)
      const listed = projectCodesOf(codes)
      if (named === '' || owner === null || listed === null) {
        throw new DomainError('shared_project_invalid')
      }
      const project = { id: `${slugOf(named)}-${deps.suffix()}`, name: named, codes: listed }
      if (!(await deps.records.create(project, owner))) throw new DomainError('project_code_taken')
      return project
    },

    async setCodes(projectId, codes) {
      const listed = projectCodesOf(codes)
      if (listed === null) throw new DomainError('shared_project_invalid')
      if (!(await deps.records.setCodes(projectId, listed))) {
        throw new DomainError('project_code_taken')
      }
      return listed
    },

    publications: (projectId) => deps.records.publications(projectId),

    async toPublish() {
      return (await deps.projects.all()).map(({ id, codes }) => ({ id, codes }))
    },

    async publishOwners(projectId, owners) {
      const addresses = owners.map((owner) => delegateAddress(owner))
      if (addresses.includes(null)) throw new DomainError('publication_invalid')
      await deps.records.setOwners(projectId, [...new Set(addresses as string[])])
    },

    async publishTimesheets(projectId, month, rows, whole) {
      // Rows the reading of a timesheet does not understand are refused whole: none is guessed.
      if (!isPeriod(month) || parseTimesheetExport({ rows })?.length !== rows.length) {
        throw new DomainError('publication_invalid')
      }
      await deps.records.setTimesheets(projectId, month, rows, whole, deps.clock.now())
    },

    async publishOrders(projectId, orders) {
      await deps.records.setOrders(projectId, orders, deps.clock.now())
    },

    async publishEconomics(projectId, period, codes) {
      if (!isPeriod(period)) throw new DomainError('publication_invalid')
      await deps.records.setEconomics(projectId, period, codes, deps.clock.now())
    },
  }
}
