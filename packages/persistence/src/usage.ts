import type { UsageRegister } from '@octo/application'
import { fitsBudget, usageMonthOf } from '@octo/domain'
import { sql, type Transaction } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

/** The register of what the runs of the model used on Postgres. */
export function createPgUsageRegister(db: OctoDatabase): UsageRegister {
  async function spentBy(
    reader: Transaction<Database> | OctoDatabase,
    personId: string,
    at: Date,
  ): Promise<number> {
    const { from, to } = usageMonthOf(at)
    const row = await reader
      .selectFrom('llm_usage')
      .select(({ fn }) => fn.sum<string | null>('cost_usd').as('spent'))
      .where('person_id', '=', personId)
      .where('at', '>=', from)
      .where('at', '<', to)
      .executeTakeFirst()
    return Number(row?.spent ?? 0)
  }

  return {
    reserve(run, budget) {
      return db.transaction().execute(async (transaction) => {
        // One reservation at a time for a person: two requests cannot both take the last room.
        await sql`SELECT pg_advisory_xact_lock(hashtext(${run.personId}))`.execute(transaction)
        if (!fitsBudget(await spentBy(transaction, run.personId, run.at), budget)) return false
        await transaction
          .insertInto('llm_usage')
          .values({
            run_id: run.id,
            person_id: run.personId,
            project_id: run.projectId,
            purpose: run.purpose,
            at: run.at,
            reserved: true,
            model: null,
            cost_usd: String(budget.reservationUsd),
          })
          .execute()
        return true
      })
    },

    async settle(runId, used) {
      await db
        .updateTable('llm_usage')
        .set({
          reserved: false,
          model: used.model,
          input_tokens: String(used.inputTokens),
          output_tokens: String(used.outputTokens),
          cache_write_tokens: String(used.cacheWriteTokens),
          cache_read_tokens: String(used.cacheReadTokens),
          cost_usd: String(used.costUsd),
        })
        .where('run_id', '=', runId)
        .execute()
    },

    async release(runId) {
      await db
        .deleteFrom('llm_usage')
        .where('run_id', '=', runId)
        .where('reserved', '=', true)
        .execute()
    },

    spent: (personId, at) => spentBy(db, personId, at),
  }
}
