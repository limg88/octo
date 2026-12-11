import type { Acquisitions } from '@octo/application'
import type { Acquisition, AcquisitionMode } from '@octo/domain'
import type { Selectable } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

function acquisitionOf(row: Selectable<Database['acquisition']>): Acquisition {
  const published = row.published_at !== null
  return {
    id: row.id,
    projectId: row.project_id,
    source: row.source,
    mode: row.mode as AcquisitionMode,
    period: row.period,
    outcome: published
      ? { added: row.added ?? 0, changed: row.changed ?? 0, unchanged: row.unchanged ?? 0 }
      : null,
  }
}

/** The acquisitions and the register of the evidence, on Postgres. */
export function createPgAcquisitions(db: OctoDatabase): Acquisitions {
  return {
    async find(projectId, id) {
      const row = await db
        .selectFrom('acquisition')
        .selectAll()
        .where('id', '=', id)
        .where('project_id', '=', projectId)
        .executeTakeFirst()
      return row ? acquisitionOf(row) : null
    },

    async open(acquisition) {
      await db
        .insertInto('acquisition')
        .values({
          id: acquisition.id,
          project_id: acquisition.projectId,
          source: acquisition.source,
          mode: acquisition.mode,
          period: acquisition.period,
          published_at: null,
          added: null,
          changed: null,
          unchanged: null,
        })
        .execute()
    },

    async addPart(projectId, acquisitionId, part) {
      const values = { sha256: part.sha256, size: String(part.size) }
      await db
        .insertInto('acquisition_part')
        .values({
          project_id: projectId,
          acquisition_id: acquisitionId,
          path: part.path,
          ...values,
        })
        .onConflict((conflict) =>
          conflict.columns(['project_id', 'acquisition_id', 'path']).doUpdateSet(values),
        )
        .execute()
    },

    async parts(projectId, acquisitionId) {
      const rows = await db
        .selectFrom('acquisition_part')
        .select(['path', 'sha256', 'size'])
        .where('project_id', '=', projectId)
        .where('acquisition_id', '=', acquisitionId)
        .orderBy('path')
        .execute()
      return rows.map((row) => ({ ...row, size: Number(row.size) }))
    },

    async register(projectId) {
      const rows = await db
        .selectFrom('evidence')
        .innerJoin('evidence_revision as revision', 'revision.evidence_id', 'evidence.id')
        // The id of an acquisition is its own inside a project only.
        .innerJoin('acquisition', (join) =>
          join
            .onRef('acquisition.id', '=', 'revision.acquisition_id')
            .onRef('acquisition.project_id', '=', 'evidence.project_id'),
        )
        .select([
          'acquisition.source',
          'evidence.id',
          'evidence.path',
          'evidence.class',
          'revision.revision',
          'revision.sha256',
          'revision.size',
        ])
        .where('evidence.project_id', '=', projectId)
        // The revision in sight is the last one of each evidence.
        .where(({ eb, selectFrom }) =>
          eb(
            'revision.revision',
            '=',
            selectFrom('evidence_revision as last')
              .select(({ fn }) => fn.max('last.revision').as('revision'))
              .whereRef('last.evidence_id', '=', 'evidence.id'),
          ),
        )
        .orderBy('evidence.path')
        .execute()
      return rows.map((row) => ({ ...row, size: Number(row.size) }))
    },

    async classify(projectId, path, evidenceClass) {
      return db.transaction().execute(async (trx) => {
        const changed = await trx
          .updateTable('evidence')
          .set({ class: evidenceClass })
          .where('project_id', '=', projectId)
          .where('path', '=', path)
          .returning('id')
          .execute()
        // The text read from the same file is shown to whom the file is.
        const texts = await trx
          .updateTable('project_text')
          .set({ class: evidenceClass })
          .where('project_id', '=', projectId)
          .where('path', '=', path)
          .executeTakeFirst()
        // A text brought from a folder has no evidence beside it: the file is known all the same.
        return changed.length > 0 || Number(texts.numUpdatedRows) > 0
      })
    },

    async revision(projectId, path, revision) {
      const rows = await db
        .selectFrom('evidence')
        .innerJoin('evidence_revision as revision', 'revision.evidence_id', 'evidence.id')
        .select(['revision.revision', 'revision.sha256'])
        .where('evidence.project_id', '=', projectId)
        .where('evidence.path', '=', path)
        .orderBy('revision.revision')
        .execute()
      const asked = rows.find((row) => row.revision === revision)
      const last = rows.at(-1)
      return asked && last ? { sha256: asked.sha256, current: last.revision } : null
    },

    async publish(acquisition, changes, outcome, at) {
      await db.transaction().execute(async (transaction) => {
        for (const change of changes) {
          if (change.isNew) {
            await transaction
              .insertInto('evidence')
              .values({ id: change.id, project_id: acquisition.projectId, path: change.path })
              .execute()
          }
          await transaction
            .insertInto('evidence_revision')
            .values({
              evidence_id: change.id,
              revision: change.revision,
              sha256: change.sha256,
              size: String(change.size),
              project_id: acquisition.projectId,
              acquisition_id: acquisition.id,
              at,
            })
            .execute()
        }
        await transaction
          .updateTable('acquisition')
          .set({ published_at: at, ...outcome })
          .where('id', '=', acquisition.id)
          .where('project_id', '=', acquisition.projectId)
          .execute()
      })
    },
  }
}
