// The desk of the worker for the engine of the server: Brainy and Galley reach a run in the same
// process, as tools of its loop, with no MCP server and no port. What they give is written in the
// register of the run like what the tools on Postgres give, and is cited the same way.
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { type FileHandle, open, realpath } from 'node:fs/promises'
import { join, normalize, sep } from 'node:path'
import { CONSULTATIONS_FOLDER, type Desk, type DeskAccess, type DeskTool } from '@octo/application'
import {
  DomainError,
  MEETING_REPORT_FILE,
  MEETING_TRANSCRIPT_FILE,
  MEETINGS_FOLDER,
  type ReadPassage,
} from '@octo/domain'

/** What a run is told the desk is: nothing to connect to, it is in the worker. */
export const LOCAL_DESK_URL = 'octo:local-desk'
/** What a section of an answer of a consulting tool starts with: the file it is written in. */
const SECTION = /^## (\S+)\n/gm
/** How the transcript tool, and only it, says at its start where it laid a transcript. */
const LAID = /^The transcript of «[^»\n]*» is in the file (\S+) \(/

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const meetingFile = (file: string): RegExp =>
  new RegExp(`^${literal(MEETINGS_FOLDER)}/[^/]+/${literal(file)}$`)
/** The only paths the consulting tools write: a section under any other is not theirs. */
const PASSAGE_PATH = new RegExp(`^${literal(CONSULTATIONS_FOLDER)}/documenti-\\d+-\\d+\\.md$`)
const REPORT_PATH = meetingFile(MEETING_REPORT_FILE)
const TRANSCRIPT_PATH = meetingFile(MEETING_TRANSCRIPT_FILE)

export type LocalDesk = Desk & {
  /** The tools a run was opened with; none for a desk closed or of another process. */
  toolsOf(access: DeskAccess | undefined): DeskTool[]
  /** Where a tool that could not answer is told, for the log of the worker. */
  report: (error: unknown) => void
}

export function createLocalDesk(options: { report?: (error: unknown) => void } = {}): LocalDesk {
  const opened = new Map<string, DeskTool[]>()
  return {
    report: options.report ?? (() => {}),
    open(tools) {
      const credential = randomUUID()
      opened.set(credential, [...tools])
      return {
        access: { url: LOCAL_DESK_URL, credential, tools: tools.map(({ name }) => name) },
        close: () => {
          opened.delete(credential)
        },
      }
    },
    toolsOf(access) {
      if (!access || access.url !== LOCAL_DESK_URL) return []
      return opened.get(access.credential) ?? []
    },
  }
}

/**
 * A plain file of the view of the run, read where it really is: never above the view, never
 * through a link; null when there is no view or no such file.
 */
async function readInView(folder: string, path: string): Promise<string | null> {
  const within = normalize(path)
  if (folder === '' || within.startsWith('..') || within.startsWith(sep)) return null
  let handle: FileHandle | undefined
  try {
    const [root, file] = await Promise.all([realpath(folder), realpath(join(folder, within))])
    if (!file.startsWith(`${root}${sep}`)) return null
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
    if (!(await handle.stat()).isFile()) return null
    return await handle.readFile('utf8')
  } catch {
    return null
  } finally {
    await handle?.close()
  }
}

type Section = { path: string; text: string }

function sectionsOf(told: string): Section[] {
  const found = [...told.matchAll(SECTION)]
  return found.map((section, index) => {
    const start = (section.index ?? 0) + section[0].length
    const end = found[index + 1]?.index ?? told.length
    return { path: section[1] ?? '', text: told.slice(start, end).trim() }
  })
}

/**
 * What of an answer is noted in the register, and with which text. A passage of the documents is
 * the file the tool wrote in the view, never the text around it: a header written inside a
 * passage names no file and is dropped. Where there are passages, nothing else is taken: a
 * meeting header among them came from inside one. A report of a meeting is taken as given.
 */
async function noted(told: string, laid: Section | null, viewFolder: string): Promise<Section[]> {
  if (laid) return [laid]
  const sections = sectionsOf(told)
  const unique = (path: string, index: number): boolean =>
    sections.findIndex((section) => section.path === path) === index
  const passages = sections.filter(
    ({ path }, index) => PASSAGE_PATH.test(path) && unique(path, index),
  )
  if (passages.length === 0) {
    return sections.filter(({ path }, index) => REPORT_PATH.test(path) && unique(path, index))
  }
  const read: Section[] = []
  for (const { path } of passages) {
    const text = await readInView(viewFolder, path)
    if (text !== null) read.push({ path, text: text.trim() })
  }
  return read
}

const nameOf = (text: string, path: string): string =>
  (text.split('\n')[0] ?? '').replace(/^# /, '') || path

/**
 * A consulting tool as the engine of the server calls it: what it gives is noted in the register
 * under the file it names, and the transcript it laid in the view is read there and given whole,
 * since the run has no tool to open files. A tool that fails says only that it could not answer.
 */
export function consultingOnDesk(
  tool: DeskTool,
  viewFolder: string,
  register: ReadPassage[],
  report: (error: unknown) => void,
): DeskTool {
  return {
    ...tool,
    description: `${tool.description} To cite what it gives, give as the document the path after "##", exactly.`,
    async call(input) {
      let said: string
      try {
        said = await tool.call(input)
      } catch (error) {
        report(error)
        const reason = error instanceof DomainError ? error.code : 'failed'
        return `The tool ${tool.name} could not answer (${reason}).`
      }
      const path = LAID.exec(said)?.[1]
      const transcript =
        path && TRANSCRIPT_PATH.test(path) ? await readInView(viewFolder, path) : null
      const laid = path && transcript !== null ? { path, text: transcript.trim() } : null
      for (const section of await noted(said, laid, viewFolder)) {
        register.push({
          document: section.path,
          name: nameOf(section.text, section.path),
          pages: null,
          seconds: null,
          text: section.text,
          origin: null,
          path: section.path,
        })
      }
      return laid ? `## ${laid.path}\n\n${transcript}` : said
    },
  }
}
