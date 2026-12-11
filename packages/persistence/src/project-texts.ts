import { createHash } from 'node:crypto'
import type { ProjectRules, ProjectTexts, TextFilter } from '@octo/application'
import {
  type EvidenceClass,
  type StoredText,
  TEXT_KINDS,
  type TextKind,
  type TextPassage,
} from '@octo/domain'
import { type Selectable, sql } from 'kysely'
import type { Database, OctoDatabase } from './database.ts'

/** The configuration of the full text search: the texts of the projects are in Italian. */
const SEARCH_CONFIG = 'italian'
const DEFAULT_SEARCH_LIMIT = 10
const DEFAULT_LIST_LIMIT = 50
/** More than any reading needs at once: a run is given a few passages, not a project. */
const MAX_LIMIT = 200

const limitOf = (filter: TextFilter | undefined, fallback: number): number =>
  Math.min(Math.max(1, filter?.limit ?? fallback), MAX_LIMIT)

const kindOf = (value: string): TextKind => TEXT_KINDS.find((kind) => kind === value) ?? 'document'

const storedOf = (row: Selectable<Database['project_text']>): StoredText => ({
  kind: kindOf(row.kind),
  id: row.id,
  revision: row.revision,
  title: row.title,
  class: row.class as EvidenceClass,
  at: row.at?.toISOString() ?? null,
  url: row.url,
  path: row.path,
  meta: row.meta as Record<string, string>,
})

type PassageRow = Pick<
  Selectable<Database['project_passage']>,
  'part' | 'page_from' | 'page_to' | 'second_from' | 'second_to' | 'text'
>

const passageOf = (row: PassageRow): TextPassage => ({
  part: row.part,
  pages: row.page_from === null ? null : { from: row.page_from, to: row.page_to ?? row.page_from },
  seconds:
    row.second_from === null
      ? null
      : { from: row.second_from, to: row.second_to ?? row.second_from },
  text: row.text,
})

/** What tells one content from another: the text, its passages and what is said of it. */
const digestOf = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

/**
 * The texts of the projects on Postgres. The search reads any of the words of a question
 * (stemmed in Italian) and ranks the passages by how well they match: a question in plain words
 * finds what shares most of them, not only what has all of them.
 */
export function createPgProjectTexts(db: OctoDatabase): ProjectTexts {
  return {
    async put(projectId, text, passages) {
      const { class: _class, ...content } = text
      const sha256 = digestOf({ content, passages })
      return db.transaction().execute(async (trx) => {
        const before = await trx
          .selectFrom('project_text')
          .select(['revision', 'sha256', 'class'])
          .where('project_id', '=', projectId)
          .where('kind', '=', text.kind)
          .where('id', '=', text.id)
          .forUpdate()
          .executeTakeFirst()
        if (before?.sha256 === sha256) {
          if (before.class !== text.class) {
            await trx
              .updateTable('project_text')
              .set({ class: text.class })
              .where('project_id', '=', projectId)
              .where('kind', '=', text.kind)
              .where('id', '=', text.id)
              .execute()
          }
          return { revision: before.revision, outcome: 'unchanged' as const }
        }
        const revision = (before?.revision ?? 0) + 1
        const row = {
          revision,
          sha256,
          title: text.title,
          class: text.class,
          at: text.at === null ? null : new Date(text.at),
          url: text.url,
          path: text.path,
          meta: JSON.stringify(text.meta),
        }
        await trx
          .insertInto('project_text')
          .values({ project_id: projectId, kind: text.kind, id: text.id, ...row })
          .onConflict((conflict) => conflict.columns(['project_id', 'kind', 'id']).doUpdateSet(row))
          .execute()
        await trx
          .deleteFrom('project_passage')
          .where('project_id', '=', projectId)
          .where('kind', '=', text.kind)
          .where('id', '=', text.id)
          .execute()
        if (passages.length > 0) {
          await trx
            .insertInto('project_passage')
            .values(
              passages.map((passage) => ({
                project_id: projectId,
                kind: text.kind,
                id: text.id,
                part: passage.part,
                page_from: passage.pages?.from ?? null,
                page_to: passage.pages?.to ?? null,
                second_from: passage.seconds?.from ?? null,
                second_to: passage.seconds?.to ?? null,
                text: passage.text,
              })),
            )
            .execute()
        }
        return { revision, outcome: before ? ('changed' as const) : ('added' as const) }
      })
    },

    async search(projectId, kinds, query, filter) {
      if (kinds.length === 0 || query.trim() === '') return []
      // Any of the words, not all: plainto_tsquery joins them with AND, made OR here.
      const asked = sql`nullif(replace(plainto_tsquery(${SEARCH_CONFIG}, ${query})::text, '&', '|'), '')::tsquery`
      let rows = db
        .selectFrom('project_passage as p')
        .innerJoin('project_text as t', (join) =>
          join
            .onRef('t.project_id', '=', 'p.project_id')
            .onRef('t.kind', '=', 'p.kind')
            .onRef('t.id', '=', 'p.id'),
        )
        .selectAll('t')
        .select([
          'p.part',
          'p.page_from',
          'p.page_to',
          'p.second_from',
          'p.second_to',
          'p.text as passage_text',
        ])
        .where('p.project_id', '=', projectId)
        .where('p.kind', 'in', [...kinds])
        .where(sql<boolean>`p.words @@ ${asked}`)
      if (filter?.classes !== undefined) {
        if (filter.classes.length === 0) return []
        rows = rows.where('t.class', 'in', [...filter.classes])
      }
      const found = await rows
        .orderBy(sql`ts_rank(p.words, ${asked})`, 'desc')
        .orderBy('t.at', 'desc')
        .limit(limitOf(filter, DEFAULT_SEARCH_LIMIT))
        .execute()
      return found.map((row) => ({
        text: storedOf(row),
        passage: passageOf({ ...row, text: row.passage_text }),
      }))
    },

    async read(projectId, kind, id, filter) {
      let query = db
        .selectFrom('project_text')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .where('id', '=', id)
      if (filter?.classes !== undefined) {
        if (filter.classes.length === 0) return null
        query = query.where('class', 'in', [...filter.classes])
      }
      const row = await query.executeTakeFirst()
      if (!row) return null
      const passages = await db
        .selectFrom('project_passage')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .where('id', '=', id)
        .orderBy('part')
        .execute()
      return { text: storedOf(row), passages: passages.map(passageOf) }
    },

    async list(projectId, kind, filter) {
      let query = db
        .selectFrom('project_text')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
      if (filter?.classes !== undefined) {
        if (filter.classes.length === 0) return []
        query = query.where('class', 'in', [...filter.classes])
      }
      const rows = await query
        .orderBy(sql`at desc nulls last`)
        .orderBy('id')
        .limit(limitOf(filter, DEFAULT_LIST_LIMIT))
        .execute()
      return rows.map(storedOf)
    },

    async within(projectId, kind, span) {
      const rows = await db
        .selectFrom('project_text')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('kind', '=', kind)
        .where('at', '>=', new Date(span.from))
        .where('at', '<', new Date(span.to))
        .orderBy('at', 'desc')
        .orderBy('id')
        .execute()
      return rows.map(storedOf)
    },

    async removeByPath(projectId, path) {
      const removed = await db
        .deleteFrom('project_text')
        .where('project_id', '=', projectId)
        .where('path', '=', path)
        .executeTakeFirst()
      return Number(removed.numDeletedRows)
    },

    async classify(projectId, path, as) {
      const changed = await db
        .updateTable('project_text')
        .set({ class: as })
        .where('project_id', '=', projectId)
        .where('path', '=', path)
        .executeTakeFirst()
      return Number(changed.numUpdatedRows)
    },

    async ofFile(projectId, path) {
      const rows = await db
        .selectFrom('project_text')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('path', '=', path)
        .orderBy('kind')
        .orderBy('id')
        .execute()
      const passages = await db
        .selectFrom('project_passage')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('id', 'in', rows.map((row) => row.id).concat(''))
        .orderBy('part')
        .execute()
      return rows.map((row) => ({
        text: storedOf(row),
        passages: passages
          .filter((passage) => passage.kind === row.kind && passage.id === row.id)
          .map(passageOf),
      }))
    },

    async files(projectId) {
      // A file read as more than one text (a report and its transcript) is named by the first.
      const rows = await db
        .selectFrom('project_text')
        .select(({ fn }) => ['path', 'class', fn.min('title').as('title')])
        .where('project_id', '=', projectId)
        .groupBy(['path', 'class'])
        .orderBy('path')
        .execute()
      return rows.map((row) => ({ path: row.path, class: row.class, title: row.title }))
    },
  }
}

/** The rules of the projects: a field of each shared project. */
export function createPgProjectRules(db: OctoDatabase): ProjectRules {
  return {
    async load(projectId) {
      const row = await db
        .selectFrom('shared_project')
        .select('rules')
        .where('id', '=', projectId)
        .executeTakeFirst()
      return row?.rules ?? ''
    },
    async save(projectId, rules) {
      await db.updateTable('shared_project').set({ rules }).where('id', '=', projectId).execute()
    },
  }
}
