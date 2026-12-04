import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MeetingTranscript, RunViews } from '@octo/application'
import {
  MEETING_META_FILE,
  MEETING_TRANSCRIPT_FILE,
  MEETINGS_FOLDER,
  type PassageOrigin,
  parseMeetingMeta,
  type StoredMeeting,
} from '@octo/domain'

/** Transcripts put in one view at most, those of the latest meetings: each is a call to Brainy. */
export const MAX_TRANSCRIPTS_PER_VIEW = 10

export type TranscriptViewsDeps = {
  /** The project a folder on the server is of. */
  projectIdOf: (projectFolder: string) => string
  /**
   * The transcripts of some meetings, by the id of the meeting, read now. Which page a
   * transcript is, is never taken from the folder: a file there could name any page.
   */
  transcripts: (
    projectId: string,
    meetingIds: readonly string[],
  ) => Promise<Map<string, MeetingTranscript>>
  report?: (error: unknown) => void
}

/** How the place the transcripts come from is named to who reads a citation. */
const TRANSCRIPTS_ORIGIN = 'Brainy'
const WEB_ADDRESS = /^https?:\/\//i

/** The meetings of a view that have a transcript in Brainy, the newest first. */
async function transcribed(viewFolder: string): Promise<StoredMeeting[]> {
  const root = join(viewFolder, MEETINGS_FOLDER)
  const folders = await readdir(root, { withFileTypes: true }).catch(() => [])
  const found: StoredMeeting[] = []
  for (const folder of folders) {
    if (!folder.isDirectory()) continue
    const path = `${MEETINGS_FOLDER}/${folder.name}/${MEETING_META_FILE}`
    const content = await readFile(join(viewFolder, path), 'utf8').catch(() => null)
    const meeting = content === null ? null : parseMeetingMeta(path, content)
    if (meeting?.transcriptId) found.push(meeting)
  }
  return found.sort((a, b) => b.started.localeCompare(a.started))
}

/**
 * Views of a project where the latest meetings have their transcript too. The transcripts are
 * never kept in the folder of the project: they are read from Brainy when a view opens, written
 * in the view alone and gone with it. A transcript that cannot be read is simply not there.
 * The view says where each one is, so that a passage quoted from it can still be found.
 */
export function createTranscriptViews(views: RunViews, deps: TranscriptViewsDeps): RunViews {
  return {
    async open(projectFolder, runId, excluded) {
      const view = await views.open(projectFolder, runId, excluded)
      const outside = new Map<string, PassageOrigin>(view.outside)
      try {
        const meetings = (await transcribed(view.folder)).slice(0, MAX_TRANSCRIPTS_PER_VIEW)
        if (meetings.length === 0) return view
        const ids = meetings.map(({ id }) => id)
        const texts = await deps.transcripts(deps.projectIdOf(projectFolder), ids)
        for (const meeting of meetings) {
          const transcript = texts.get(meeting.id)
          if (transcript === undefined) continue
          const path = `${meeting.folder}/${MEETING_TRANSCRIPT_FILE}`
          await writeFile(join(view.folder, path), transcript.text)
          if (WEB_ADDRESS.test(transcript.url)) {
            outside.set(path, { name: TRANSCRIPTS_ORIGIN, url: transcript.url })
          }
        }
      } catch (error) {
        deps.report?.(error)
      }
      return { ...view, outside }
    },
  }
}
