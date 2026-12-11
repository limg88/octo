import type { CompanyRecords, Delegations, Memberships, ProjectOrder } from '@octo/application'
import { buKey, type Membership, managedUnits, signInAddressOf } from '@octo/domain'
import { sql } from 'kysely'
import type { OctoDatabase } from './database.ts'

/**
 * The roles of a person, from the database: owner of the projects whose codes the company system
 * says they manage; delegate where somebody who still owns the project let them; responsible for
 * the projects of the business units the organization gave them. A person is known by the
 * address they sign in with, never by the mail address a token carries.
 */
export function createPgMemberships(db: OctoDatabase): Memberships {
  return {
    async of(identity, roles = []) {
      const address = signInAddressOf(identity)
      const found: Membership[] = []
      if (address !== null) {
        const owned = await db
          .selectFrom('project_owner')
          .select('project_id')
          .distinct()
          .where('email', '=', address)
          .execute()
        const delegated = await db
          .selectFrom('delegation')
          .innerJoin('project_owner', (join) =>
            join
              .onRef('project_owner.project_id', '=', 'delegation.project_id')
              // A delegation falls with the ownership of who gave it.
              .onRef('project_owner.email', '=', 'delegation.by_address'),
          )
          .select('delegation.project_id')
          .distinct()
          .where('delegation.delegate', '=', address)
          .execute()
        found.push(
          ...owned.map((row) => ({ projectId: row.project_id, role: 'owner' as const })),
          ...delegated.map((row) => ({ projectId: row.project_id, role: 'delegate' as const })),
        )
      }
      const units = managedUnits(roles)
      if (units.length > 0) {
        const projects = await db
          .selectFrom('shared_project')
          .select(['id', 'bu'])
          .where('bu', 'is not', null)
          .execute()
        found.push(
          ...projects
            .filter((project) => units.includes(buKey(project.bu ?? '')))
            .map((project) => ({ projectId: project.id, role: 'bu_manager' as const })),
        )
      }
      return found
    },
  }
}

export function createPgDelegations(db: OctoDatabase): Delegations {
  return {
    async give(projectId, delegation) {
      const written = {
        by_id: delegation.by.id,
        by_name: delegation.by.name,
        by_address: delegation.by.address,
        at: new Date(delegation.at),
      }
      await db
        .insertInto('delegation')
        .values({ project_id: projectId, delegate: delegation.delegate, ...written })
        .onConflict((conflict) => conflict.columns(['project_id', 'delegate']).doUpdateSet(written))
        .execute()
    },

    async takeBack(projectId, delegate) {
      await db
        .deleteFrom('delegation')
        .where('project_id', '=', projectId)
        .where('delegate', '=', delegate)
        .execute()
    },

    async of(projectId) {
      const rows = await db
        .selectFrom('delegation')
        .innerJoin('project_owner', (join) =>
          join
            .onRef('project_owner.project_id', '=', 'delegation.project_id')
            .onRef('project_owner.email', '=', 'delegation.by_address'),
        )
        .selectAll('delegation')
        .where('delegation.project_id', '=', projectId)
        .orderBy('delegation.delegate')
        .execute()
      return rows.map((row) => ({
        delegate: row.delegate,
        by: { id: row.by_id, name: row.by_name, address: row.by_address },
        at: row.at.toISOString(),
      }))
    },
  }
}

const amountOf = (kept: string | null): number | null => (kept === null ? null : Number(kept))
const kept = (amount: number | null): string | null => (amount === null ? null : String(amount))

/** What the remote reader publishes of the company system, on Postgres. */
export function createPgCompanyRecords(db: OctoDatabase): CompanyRecords {
  return {
    async setOwners(projectId, owners) {
      await db.transaction().execute(async (transaction) => {
        await transaction.deleteFrom('project_owner').where('project_id', '=', projectId).execute()
        if (owners.length === 0) return
        await transaction
          .insertInto('project_owner')
          .values(owners.map((email) => ({ project_id: projectId, email })))
          .execute()
      })
    },

    async setEconomics(projectId, period, codes, at) {
      await db.transaction().execute(async (transaction) => {
        await transaction
          .deleteFrom('project_economics')
          .where('project_id', '=', projectId)
          .execute()
        if (codes.length === 0) return
        await transaction
          .insertInto('project_economics')
          .values(
            codes.map((code) => ({
              project_id: projectId,
              code: code.code,
              name: code.name,
              ordered: kept(code.ordered),
              invoiced: kept(code.invoiced),
              recognized: kept(code.recognized),
              period,
              at,
            })),
          )
          .execute()
      })
    },

    async economics(projectId) {
      const rows = await db
        .selectFrom('project_economics')
        .selectAll()
        .where('project_id', '=', projectId)
        .orderBy('code')
        .execute()
      const [first] = rows
      return {
        codes: rows.map((row) => ({
          code: row.code,
          name: row.name,
          ordered: amountOf(row.ordered),
          invoiced: amountOf(row.invoiced),
          recognized: amountOf(row.recognized),
        })),
        published: first ? { period: first.period, at: first.at.toISOString() } : null,
      }
    },

    async setTimesheets(projectId, month, rows, whole, at) {
      const kept = { rows: JSON.stringify(rows), whole, at }
      await db
        .insertInto('company_timesheet')
        .values({ project_id: projectId, month, ...kept })
        .onConflict((conflict) => conflict.columns(['project_id', 'month']).doUpdateSet(kept))
        .execute()
    },

    async timesheets(projectId) {
      const months = await db
        .selectFrom('company_timesheet')
        .select(['month', 'rows', 'whole'])
        .where('project_id', '=', projectId)
        .orderBy('month')
        .execute()
      if (months.length === 0) return null
      return {
        rows: months.flatMap((month) => month.rows as unknown[]),
        wholeMonths: months.filter((month) => month.whole).map((month) => month.month),
      }
    },

    async setOrders(projectId, orders, at) {
      const kept = { orders: JSON.stringify(orders), at }
      await db
        .insertInto('company_orders')
        .values({ project_id: projectId, ...kept })
        .onConflict((conflict) => conflict.column('project_id').doUpdateSet(kept))
        .execute()
    },

    async orders(projectId) {
      const row = await db
        .selectFrom('company_orders')
        .select('orders')
        .where('project_id', '=', projectId)
        .executeTakeFirst()
      return row ? (row.orders as ProjectOrder[]) : null
    },

    create(project, owner) {
      return db.transaction().execute(async (transaction) => {
        // One at a time: two people cannot both take the same code.
        await sql`LOCK TABLE shared_project IN SHARE ROW EXCLUSIVE MODE`.execute(transaction)
        const taken = await transaction
          .selectFrom('shared_project')
          .select('id')
          .where(sql<boolean>`codes && ${sql.val([...project.codes])}::text[]`)
          .executeTakeFirst()
        if (taken) return false
        await transaction
          .insertInto('shared_project')
          .values({ id: project.id, name: project.name, codes: [...project.codes], bu: null })
          .execute()
        await transaction
          .insertInto('project_owner')
          .values({ project_id: project.id, email: owner })
          .execute()
        return true
      })
    },

    setCodes(projectId, codes) {
      return db.transaction().execute(async (transaction) => {
        // As a project is made: two people cannot both take the same code.
        await sql`LOCK TABLE shared_project IN SHARE ROW EXCLUSIVE MODE`.execute(transaction)
        const taken = await transaction
          .selectFrom('shared_project')
          .select('id')
          .where('id', '!=', projectId)
          .where(sql<boolean>`codes && ${sql.val([...codes])}::text[]`)
          .executeTakeFirst()
        if (taken) return false
        await transaction
          .updateTable('shared_project')
          .set({ codes: [...codes] })
          .where('id', '=', projectId)
          .execute()
        return true
      })
    },

    async publications(projectId) {
      const latest = async (
        table: 'company_timesheet' | 'company_orders' | 'project_economics',
      ) => {
        const row = await db
          .selectFrom(table)
          .select((select) => select.fn.max('at').as('at'))
          .where('project_id', '=', projectId)
          .executeTakeFirst()
        return row?.at ? new Date(row.at as Date).toISOString() : null
      }
      return {
        timesheets: await latest('company_timesheet'),
        orders: await latest('company_orders'),
        economics: await latest('project_economics'),
      }
    },

    async setUnit(projectId, unit) {
      await db.updateTable('shared_project').set({ bu: unit }).where('id', '=', projectId).execute()
    },
  }
}
