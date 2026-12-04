// The desk of the worker for the engine of the server: Brainy and Galley reach a run in the same
// process, as tools of its loop, with no MCP server and no port. What they give is written in the
// register of the run like what the tools on Postgres give, and is cited the same way.
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, normalize, sep } from 'node:path'
import type { Desk, DeskAccess, DeskTool } from '@octo/application'
import type { ReadPassage } from '@octo/domain'

/** What a run is told the desk is: nothing to connect to, it is in the worker. */
export const LOCAL_DESK_URL = 'octo:local-desk'
/** What a section of an answer of a consulting tool starts with: the file it is written in. */
const SECTION = /^## (\S+)\n/gm
/** How a consulting tool says where it laid a long text, to read there. */
const LAID = /is in the file (\S+) \(/

export type LocalDesk = Desk & {
  /** The tools a run was opened with; none for a desk closed or of another process. */
  toolsOf(access: DeskAccess | undefined): DeskTool[]
}

export function createLocalDesk(): LocalDesk {
  const open = new Map<string, DeskTool[]>()
  return {
    open(tools) {
      const credential = randomUUID()
      open.set(credential, [...tools])
      return {
        access: { url: LOCAL_DESK_URL, credential, tools: tools.map(({ name }) => name) },
        close: () => {
          open.delete(credential)
        },
      }
    },
    toolsOf(access) {
      if (!access || access.url !== LOCAL_DESK_URL) return []
      return open.get(access.credential) ?? []
    },
  }
}

/** A file of the view of the run, never above it. */
function inView(folder: string, path: string): string | null {
  const within = normalize(path)
  if (within.startsWith('..') || within.startsWith(sep)) return null
  return join(folder, within)
}

/**
 * A consulting tool as the engine of the server calls it: each section of what it gives is noted
 * in the register under the file it names, and a text it laid in the view is read there and given
 * whole, since the run has no tool to open files.
 */
export function consultingOnDesk(
  tool: DeskTool,
  viewFolder: string,
  register: ReadPassage[],
): DeskTool {
  return {
    ...tool,
    description: `${tool.description} To cite what it gives, give as the document the path after "##", exactly.`,
    async call(input) {
      const said = await tool.call(input)
      const laid = LAID.exec(said)?.[1]
      const file = laid ? inView(viewFolder, laid) : null
      const told = laid && file ? `## ${laid}\n\n${await readFile(file, 'utf8')}` : said
      const sections = [...told.matchAll(SECTION)]
      for (const [index, section] of sections.entries()) {
        const path = section[1] ?? ''
        const start = (section.index ?? 0) + section[0].length
        const end = sections[index + 1]?.index ?? told.length
        const text = told.slice(start, end).trim()
        register.push({
          document: path,
          name: text.split('\n')[0] ?? path,
          pages: null,
          seconds: null,
          text,
          origin: null,
          path,
        })
      }
      return told
    },
  }
}
