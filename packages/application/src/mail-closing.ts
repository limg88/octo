import {
  applyMailClosing,
  type ClosingVerdict,
  checkCitation,
  type LiveSource,
  type ModelSettings,
  type OpenPointRegister,
  type Project,
  romeDateString,
  type StoredMail,
} from '@octo/domain'
import { CLOSING_WINDOW_DAYS } from './day-closing.ts'
import type { OpenPoints } from './open-points.ts'
import type { AgentProgress, Clock, EvidenceReader, TodayJudge } from './ports.ts'

export type MailClosingDeps = {
  points: Pick<OpenPoints, 'register' | 'keep'>
  judge: Pick<TodayJudge, 'pointsInMail'>
  evidence: EvidenceReader
  clock: Clock
  models?: (project: Project) => Promise<ModelSettings>
  liveSources?: (project: Project) => Promise<LiveSource[]>
}

export type CloseByMailInput = {
  /** The mail the colleagues of the project wrote, to anybody. */
  mails: readonly StoredMail[]
  onProgress?: (progress: AgentProgress) => void
  signal?: AbortSignal
}

export type MailClosing = {
  /**
   * Asks Claude what the mail of colleagues not yet read says of the open points. The code
   * checks every quote in the mail it is of before a point is closed.
   */
  close(project: Project, input: CloseByMailInput): Promise<OpenPointRegister>
}

const DAY_MS = 24 * 60 * 60 * 1000
/** Mails of colleagues read in one run at most, the latest ones. */
export const MAX_MAILS_PER_MAIL_CLOSING = 20

/**
 * The open points a mail of a colleague closes, with the rules of the closing of the day on the
 * meetings: Claude reads, the code checks, and a point is never closed on words that are not in
 * the mail, nor when the PM changed it while Claude was reading.
 */
export function createMailClosing(deps: MailClosingDeps): MailClosing {
  return {
    async close(project, input) {
      const asked = await deps.points.register(project)
      const open = asked.points.filter((point) => point.state === 'open')
      const since = deps.clock.now().getTime() - CLOSING_WINDOW_DAYS * DAY_MS
      const read = new Set(asked.readMails)
      const unread = input.mails
        .filter((mail) => Date.parse(mail.date) >= since && !read.has(mail.id))
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
        .slice(-MAX_MAILS_PER_MAIL_CLOSING)
      if (!deps.judge.pointsInMail || open.length === 0 || unread.length === 0) return asked
      const day = romeDateString(deps.clock.now())
      const proposed = await deps.judge.pointsInMail({
        projectFolder: project.folder,
        day,
        points: open.map(({ id, title, owner, due }) => ({ id, title, owner, due })),
        mails: unread.map(({ id, path, from, subject, date }) => ({
          id,
          path,
          from,
          subject,
          date,
        })),
        model: (await deps.models?.(project))?.ask ?? null,
        liveSources: (await deps.liveSources?.(project)) ?? [],
        ...(input.onProgress ? { onProgress: input.onProgress } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      })
      const given = new Set(unread.map((mail) => mail.path))
      const verdicts: ClosingVerdict[] = []
      for (const verdict of proposed) {
        // The words count only when they are in a mail Claude was given.
        const found = given.has(verdict.path)
          ? checkCitation(
              { n: 1, path: verdict.path, quote: verdict.quote },
              await deps.evidence.read(project.folder, verdict.path),
            )
          : null
        verdicts.push({
          id: verdict.id,
          outcome: verdict.outcome,
          said: verdict.said,
          source: {
            path: verdict.path,
            quote: verdict.quote,
            verified: found?.status === 'verified',
          },
          meeting: null,
        })
      }
      // The register is read again: what the PM changed while Claude was reading stays theirs.
      const current = await deps.points.register(project)
      const next = applyMailClosing(current, asked.points, {
        day,
        read: unread.map((mail) => mail.id),
        verdicts,
      })
      return deps.points.keep(project, next)
    },
  }
}
