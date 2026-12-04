import type { MeetingSource } from '@octo/application'
import { type Brainy, type BrainyRow, McpToolError } from '@octo/connectors'
import type { MeetingRow } from '@octo/domain'
import { feedFailure } from './connector-feed-reader.ts'

/** The properties of a meeting in Brainy, as the recorder names them. */
const PROPERTY = {
  title: 'Name',
  day: 'Date',
  time: 'Time',
  minutes: 'Duration (min)',
  project: 'Project',
  people: 'People',
  summary: 'Summary',
} as const
/** How the recorder titles the sub-page that holds the transcript of a meeting. */
const TRANSCRIPT_TITLE = /^Transcript:/i
const TITLE_LINE = /^# [^\n]*\n+/

const rowOf = (row: BrainyRow): MeetingRow => {
  const value = (name: keyof typeof PROPERTY): string => row.properties[PROPERTY[name]] ?? ''
  return {
    id: row.id,
    url: row.url,
    title: value('title'),
    // A date with a time is an instant: the day is its first ten characters.
    day: value('day').slice(0, 'YYYY-MM-DD'.length),
    time: value('time'),
    minutes: value('minutes'),
    project: value('project'),
    people: value('people'),
    summary: value('summary'),
    editedAt: row.editedAt,
  }
}

/** A failure of Brainy as a code the interface explains. */
async function told<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work()
  } catch (error) {
    throw feedFailure(error)
  }
}

/** The meetings of a project read from its collection in Brainy, as one person. */
export function createBrainyMeetingSource(brainy: Brainy): MeetingSource {
  return {
    list: (config, editedAfter) =>
      told(async () => {
        const { name } = await brainy.collection(config.collectionId)
        const rows = await brainy.rows(
          config.collectionId,
          editedAfter === null ? {} : { editedAfter },
        )
        return { collection: name, rows: rows.map(rowOf) }
      }),

    report: (meetingId) =>
      told(async () => {
        const page = await brainy.page(meetingId)
        const under = await brainy.pages({ parentId: meetingId })
        const transcript = under.find((child) => TRANSCRIPT_TITLE.test(child.title))
        return {
          text: page.markdown,
          revision: page.revision,
          transcriptId: transcript?.id ?? null,
        }
      }),

    transcript: (transcriptId) =>
      told(async () => {
        try {
          return (await brainy.page(transcriptId)).markdown.replace(TITLE_LINE, '')
        } catch (error) {
          // The page is gone, or no longer open to this person: the meeting has no transcript.
          if (error instanceof McpToolError) return null
          throw error
        }
      }),
  }
}
