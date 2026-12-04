import type { CheckedAnswer } from './answer.ts'
import { DomainError, type DomainErrorCode } from './errors.ts'
import { OCTO_FOLDER, PRIVATE_FOLDER, SETTINGS_FOLDER, STATE_FOLDER } from './extracted-document.ts'
import type { LinkedService } from './server-readings.ts'

/**
 * Where an Octo from before a folder could be shared kept the questions of a project, inside its
 * folder. They are now kept with the app, each person their own; what is still here is taken out
 * by the computer that asked it. Earlier answers are not a source: nothing in here may be cited.
 */
export const HISTORY_FOLDER = `${OCTO_FOLDER}/.cronologia`

/**
 * The folders of a project that are never a source: not searched, not read, not cited. The last
 * holds the deliverables in the making.
 */
export const UNCITABLE_FOLDERS = [
  HISTORY_FOLDER,
  SETTINGS_FOLDER,
  PRIVATE_FOLDER,
  STATE_FOLDER,
  `${OCTO_FOLDER}/.lavori`,
] as const

/**
 * Where the files the PM attaches to a conversation of «Chiedi» are kept. It is inside a folder
 * that is never a source, and it is the exception: what is attached is read and cited, in the
 * conversation it was attached to.
 */
export const CHAT_FILES_FOLDER = `${OCTO_FOLDER}/.lavori/chiedi`
/**
 * True for a path of a folder that is never a source, as a path from the folder of the project.
 * What is attached to a conversation is the exception the reader makes; here it is not one.
 */
export function isUncitablePath(path: string): boolean {
  return UNCITABLE_FOLDERS.some((folder) => path === folder || path.startsWith(`${folder}/`))
}

const CONVERSATION_ID = /^[\w-]{1,80}$/
/** The folder of the attachments of a conversation; an id that could name another place is refused. */
export function chatFilesFolder(conversationId: string): string {
  if (!CONVERSATION_ID.test(conversationId)) throw new DomainError('attachment_unsupported')
  return `${CHAT_FILES_FOLDER}/${conversationId}`
}
/** The formats read as they are; the documents go through the readers Octo has. */
export const PLAIN_ATTACHMENTS: readonly string[] = ['md', 'txt', 'csv', 'json']
/** A file attached to a conversation: its name, and the path of what who answers reads of it. */
export type ChatAttachment = { name: string; path: string }

/** One question of the PM with its outcome: a checked answer or the reason it failed. */
export type QuestionRecord = {
  id: string
  projectId: string
  question: string
  askedAt: string
  durationMs: number
  answer: CheckedAnswer | null
  error: DomainErrorCode | null
  /** The model that answered, as Claude Code named it; absent in what was asked before. */
  model?: string | null | undefined
  /** The conversation the question belongs to; absent in what was asked before there were any. */
  conversationId?: string | undefined
  /** Only for a question answered with calculations: what the run wrote, and where it was kept. */
  work?: QuestionWork | undefined
  /** Only on the server: what the run asked of Brainy and Galley while it answered, in order. */
  consultations?: Consultation[] | undefined
  /** Only on the server: the services of the project that who asked did not link, so not asked. */
  unlinked?: LinkedService[] | undefined
}

export const CONSULTATION_OUTCOMES = ['found', 'nothing', 'refused', 'failed'] as const
export type ConsultationOutcome = (typeof CONSULTATION_OUTCOMES)[number]

/**
 * One thing a run asked of a service through the desk of the worker: the tool, the words asked,
 * how much came back. `refused`: over what a question may ask; `failed`: the service gave no
 * answer. What was read is not kept here.
 */
export type Consultation = {
  tool: string
  asked: string
  found: number
  outcome: ConsultationOutcome
}

/** What one question may ask of the services: each asking is time, and words the model pays. */
export const MAX_CONSULTATIONS_PER_QUESTION = 12
/** How much of what was asked is kept in the trace. */
export const MAX_CONSULTATION_ASKED_CHARS = 200

/**
 * What a run with calculations left in its work folder, outside the project: the names of the
 * files, and the folder of the project the PM had them copied to (null until then).
 */
export type QuestionWork = { files: string[]; keptIn: string | null }

/** Where the files of a calculation go when the PM keeps them, one folder per question. */
export const ANALYSIS_FOLDER = `${OCTO_FOLDER}/analisi`

/** The conversation of the questions asked before there were conversations. */
export const LEGACY_CONVERSATION = 'precedenti'

/** The questions asked one after the other on the same matter, each knowing those before it. */
export type Conversation = {
  id: string
  /** Its first question: what the PM recognises it by. */
  title: string
  startedAt: string
  lastAt: string
  records: QuestionRecord[]
}

/** A question and its answer, as the next question of the conversation is told of them. */
export type ConversationTurn = { question: string; answer: string }

/** How much of a conversation goes with a new question: the latest turns, each cut short. */
const MAX_TURNS = 6
const MAX_TURN_ANSWER_CHARS = 4000

export const conversationOf = (record: QuestionRecord): string =>
  record.conversationId ?? LEGACY_CONVERSATION

/** The conversations of a project, the one asked in last first; each with its questions in order. */
export function conversationsOf(records: readonly QuestionRecord[]): Conversation[] {
  const byId = new Map<string, Conversation>()
  for (const record of records) {
    const id = conversationOf(record)
    const known = byId.get(id)
    if (known) {
      known.records.push(record)
      known.lastAt = record.askedAt
    } else {
      byId.set(id, {
        id,
        title: record.question,
        startedAt: record.askedAt,
        lastAt: record.askedAt,
        records: [record],
      })
    }
  }
  return [...byId.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}

/**
 * What a new question of a conversation is told of the ones before it: the latest that had an
 * answer. A question that failed taught nothing, and is left out.
 */
export function earlierTurns(
  records: readonly QuestionRecord[],
  conversationId: string,
): ConversationTurn[] {
  return records
    .filter((record) => conversationOf(record) === conversationId && record.answer !== null)
    .slice(-MAX_TURNS)
    .map((record) => ({
      question: record.question,
      answer: (record.answer?.text ?? '').slice(0, MAX_TURN_ANSWER_CHARS),
    }))
}

export function cleanQuestion(question: string): string {
  const cleaned = question.trim()
  if (cleaned.length === 0) throw new DomainError('empty_question')
  return cleaned
}
