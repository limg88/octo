// «Oggi», the meetings of the day, the comments of the tracker and the glossary on the server
// engine: the same ports and the same shapes as the CLI (src/claude), the project read through the
// tools of the desk. Every quote is checked on what the tools gave in the run before the code of
// the page sees it, and comes back with the file it was read from.
import type {
  GlossaryAdvisor,
  JudgeRequest,
  MeetingReader,
  TodayJudge,
  TrackerAdvisor,
} from '@octo/application'
import {
  checkDocumentCitation,
  documentIdOfPath,
  MAX_MEETINGS_PER_PREP,
  NOW_LIMIT,
  type ReadPassage,
} from '@octo/domain'
import { MAX_GLOSSARY_PROPOSALS, pairsSchema } from '../claude/glossary-advisor.ts'
import { closingSchema, MAX_POINTS_PER_CLOSING, prepSchema } from '../claude/meeting-reader.ts'
import {
  judgementsSchema,
  MAX_MAILS_PER_RUN,
  MAX_RISKS_PER_RUN,
  MAX_SENT_PER_RUN,
  mailPointsSchema,
  placesSchema,
  replyBySchema,
  risksSchema,
  summarySchema,
} from '../claude/today-judge.ts'
import {
  commentSchema,
  MAX_COMMENT_SENTENCES,
  MAX_REMINDER_CHARS,
  reminderSchema,
} from '../claude/tracker-advisor.ts'
import { citedOnDesk, type OpenAiEngineDeps, runOnDesk } from './desk-run.ts'
import {
  DESK_DAY_CLOSING_PROMPT,
  DESK_GLOSSARY_PROMPT,
  DESK_MAIL_JUDGE_PROMPT,
  DESK_MAIL_POINTS_PROMPT,
  DESK_MEETING_PLACE_PROMPT,
  DESK_MEETING_PREP_PROMPT,
  DESK_NOW_SUMMARY_PROMPT,
  DESK_REPLY_BY_PROMPT,
  DESK_RISK_JUDGE_PROMPT,
  DESK_TRACKER_COMMENT_PROMPT,
  DESK_TRACKER_REMINDER_PROMPT,
  withProjectRules,
} from './prompts/desk.ts'

/** The keys under which what a run is told names files: on the desk they name texts. */
const PATH_KEYS = new Set(['path', 'files', 'lastFiles', 'mails'])

/** What a run is told, with each file named by the id of its text; a file with none is left out. */
export function withDocumentIds(value: unknown, key = ''): unknown {
  if (PATH_KEYS.has(key) && typeof value === 'string') return documentIdOfPath(value)
  if (Array.isArray(value)) {
    if (PATH_KEYS.has(key) && value.every((item) => typeof item === 'string')) {
      return value.flatMap((path: string) => documentIdOfPath(path) ?? [])
    }
    return value.map((item) => withDocumentIds(item))
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, withDocumentIds(item, name)]),
    )
  }
  return value
}

const told = (value: unknown): string => JSON.stringify(withDocumentIds(value), null, 1)

/** The callbacks and the place of a request, as a run on the desk takes them. */
const runOf = (request: JudgeRequest) => ({
  place: request.place,
  onModel: request.onModel,
  onUsage: request.onUsage,
  onProgress: request.onProgress,
  signal: request.signal,
})

const prompt = (text: string) => (rules: string) => withProjectRules(text, rules)

/** A quote of a mail the run read, checked on the register of that run. */
function quotedFrom(document: string | null, quote: string, register: readonly ReadPassage[]) {
  if (document === null) return false
  const checked = checkDocumentCitation({ kind: 'document', n: 1, document, quote }, register)
  return checked.status === 'verified'
}

export function createOpenAiTodayJudge(deps: OpenAiEngineDeps): TodayJudge {
  return {
    async mails(request) {
      const mails = request.mails.slice(0, MAX_MAILS_PER_RUN)
      if (mails.length === 0) return []
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_MAIL_JUDGE_PROMPT),
        input: told({ pm: request.pm ?? { name: null, addresses: [] }, mails }),
        schema: judgementsSchema,
      })
      const documents = new Map(mails.map((mail) => [mail.id, documentIdOfPath(mail.path)]))
      return result.mails.filter((judged) =>
        quotedFrom(documents.get(judged.id) ?? null, judged.quote, register),
      )
    },

    async replyBy(request) {
      const mails = request.mails.slice(0, MAX_SENT_PER_RUN)
      if (mails.length === 0) return []
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: () => DESK_REPLY_BY_PROMPT,
        input: told({ mails }),
        schema: replyBySchema,
      })
      const documents = new Map(mails.map((mail) => [mail.id, documentIdOfPath(mail.path)]))
      // A day named in words no tool gave is no day: the mail is said to name none.
      return result.mails
        .filter((said) => documents.has(said.id))
        .map((said) =>
          said.replyBy !== null && quotedFrom(documents.get(said.id) ?? null, said.quote, register)
            ? said
            : { id: said.id, replyBy: null, quote: '' },
        )
    },

    async pointsInMail(request) {
      if (request.points.length === 0 || request.mails.length === 0) return []
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_MAIL_POINTS_PROMPT),
        input: told({ day: request.day, points: request.points, mails: request.mails }),
        schema: mailPointsSchema,
      })
      const cited = citedOnDesk(result.verdicts, register)
      const found = new Set(cited.map((verdict) => verdict.id))
      // A point read closed on words no tool gave keeps its verdict without a file: the code of
      // the page finds no mail for it, and the point waits for the PM instead of being closed.
      const unfound = result.verdicts.filter(
        (verdict) => verdict.outcome === 'resolved' && !found.has(verdict.id),
      )
      return [...cited, ...unfound]
    },

    async risks(request) {
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_RISK_JUDGE_PROMPT),
        input: told({ alreadyInTheRegister: request.known }),
        schema: risksSchema,
      })
      return citedOnDesk(result.risks, register).slice(0, MAX_RISKS_PER_RUN)
    },

    async summary(request) {
      if (request.items.length === 0) return []
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_NOW_SUMMARY_PROMPT),
        input: told({ day: request.day, items: request.items }),
        schema: summarySchema,
      })
      return citedOnDesk(result.sentences, register).slice(0, NOW_LIMIT)
    },

    async meetings(request) {
      if (request.meetings.length === 0) return []
      const { result } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        reads: false,
        systemPrompt: () => DESK_MEETING_PLACE_PROMPT,
        input: told({ project: request.project, meetings: request.meetings }),
        schema: placesSchema,
      })
      return result.meetings
    },
  }
}

export function createOpenAiMeetingReader(deps: OpenAiEngineDeps): MeetingReader {
  return {
    async closing(request) {
      if (request.meetings.length === 0) return { verdicts: [], points: [] }
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_DAY_CLOSING_PROMPT),
        input: told({
          day: request.day,
          pm: request.pm ?? null,
          points: request.points,
          meetings: request.meetings,
        }),
        schema: closingSchema,
      })
      return {
        verdicts: citedOnDesk(result.verdicts, register),
        points: citedOnDesk(result.points, register).slice(0, MAX_POINTS_PER_CLOSING),
      }
    },

    async prep(request) {
      const meetings = request.meetings.slice(0, MAX_MEETINGS_PER_PREP)
      if (meetings.length === 0) return []
      const { result, register } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_MEETING_PREP_PROMPT),
        input: told({ day: request.day, meetings }),
        schema: prepSchema,
      })
      return citedOnDesk(result.notes, register)
    },
  }
}

export function createOpenAiTrackerAdvisor(deps: OpenAiEngineDeps): TrackerAdvisor {
  return {
    async comment(request) {
      const { result } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_TRACKER_COMMENT_PROMPT),
        input: JSON.stringify({ figures: request.figures }, null, 1),
        schema: commentSchema,
      })
      return result.sentences.slice(0, MAX_COMMENT_SENTENCES)
    },

    async reminder(request) {
      const { result } = await runOnDesk(deps, {
        ...runOf(request),
        task: 'ask',
        systemPrompt: prompt(DESK_TRACKER_REMINDER_PROMPT),
        input: JSON.stringify({ item: request.item, from: request.from }, null, 1),
        schema: reminderSchema,
      })
      return { to: result.to, text: result.text.slice(0, MAX_REMINDER_CHARS) }
    },
  }
}

export function createOpenAiGlossaryAdvisor(deps: OpenAiEngineDeps): GlossaryAdvisor {
  return {
    async propose(request) {
      const { result } = await runOnDesk(deps, {
        task: 'ask',
        place: request.place,
        systemPrompt: prompt(DESK_GLOSSARY_PROMPT),
        input: JSON.stringify({ known: request.known }, null, 1),
        schema: pairsSchema,
        signal: request.signal,
      })
      return result.pairs.slice(0, MAX_GLOSSARY_PROPOSALS)
    },
  }
}
