// The texts and the rules of the projects in memory, for the tests and the demos: the same
// contract as the Postgres adapters, with a plain search on words in place of the full text one.

import type { StoredText, TextPassage } from '@octo/domain'
import type { ProjectRules, ProjectTexts, TextFilter, TextHit } from '../../src/index.ts'

type Kept = { text: StoredText; passages: TextPassage[]; content: string }

const allowed = (text: StoredText, filter?: TextFilter): boolean =>
  filter?.classes === undefined || filter.classes.includes(text.class)

const words = (query: string): string[] =>
  query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2)

export function createMemoryTexts(): ProjectTexts & { all(): Kept[] } {
  const kept = new Map<string, Kept>()
  const key = (projectId: string, kind: string, id: string) => `${projectId}\n${kind}\n${id}`
  const ofProject = (projectId: string) =>
    [...kept.entries()].filter(([at]) => at.startsWith(`${projectId}\n`)).map(([, entry]) => entry)
  return {
    all: () => [...kept.values()],
    async put(projectId, text, passages) {
      const at = key(projectId, text.kind, text.id)
      const content = JSON.stringify({ text, passages })
      const before = kept.get(at)
      if (before?.content === content)
        return { revision: before.text.revision, outcome: 'unchanged' }
      const revision = (before?.text.revision ?? 0) + 1
      kept.set(at, { text: { ...text, revision }, passages: [...passages], content })
      return { revision, outcome: before ? 'changed' : 'added' }
    },
    async search(projectId, kinds, query, filter) {
      const sought = words(query)
      const hits: Array<TextHit & { score: number }> = []
      for (const { text, passages } of ofProject(projectId)) {
        if (!kinds.includes(text.kind) || !allowed(text, filter)) continue
        for (const passage of passages) {
          const lower = passage.text.toLowerCase()
          const score = sought.filter((word) => lower.includes(word)).length
          if (score > 0) hits.push({ text, passage, score })
        }
      }
      return hits
        .sort((a, b) => b.score - a.score)
        .slice(0, filter?.limit ?? 10)
        .map(({ text, passage }) => ({ text, passage }))
    },
    async read(projectId, kind, id, filter) {
      const found = kept.get(key(projectId, kind, id))
      return found && allowed(found.text, filter)
        ? { text: found.text, passages: found.passages }
        : null
    },
    async list(projectId, kind, filter) {
      return ofProject(projectId)
        .map(({ text }) => text)
        .filter((text) => text.kind === kind && allowed(text, filter))
        .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
        .slice(0, filter?.limit ?? 50)
    },
    async removeByPath(projectId, path) {
      let removed = 0
      for (const [at, entry] of kept) {
        if (at.startsWith(`${projectId}\n`) && entry.text.path === path) {
          kept.delete(at)
          removed += 1
        }
      }
      return removed
    },
    async classify(projectId, path, as) {
      let changed = 0
      for (const entry of ofProject(projectId)) {
        if (entry.text.path !== path) continue
        entry.text = { ...entry.text, class: as }
        changed += 1
      }
      return changed
    },
  }
}

export function createMemoryRules(): ProjectRules {
  const rules = new Map<string, string>()
  return {
    load: async (projectId) => rules.get(projectId) ?? '',
    save: async (projectId, text) => {
      rules.set(projectId, text)
    },
  }
}
