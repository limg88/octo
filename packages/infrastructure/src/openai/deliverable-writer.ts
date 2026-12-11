// The writer of deliverables on the server engine: the same port and the same instructions as the
// CLI (src/claude), the project read through the tools of the desk. A draft cites documents by id
// and comes back with the register of the run, the only thing its citations are checked on.
import type { DeliverableWriter, DraftRequest } from '@octo/application'
import { type DeliverableDraft, RED_TEAM_SEVERITIES } from '@octo/domain'
import type { z } from 'zod'
import {
  deckDraftSchema,
  estimateDraftSchema,
  kindCorrectionPrompt,
  kindCorrectionSchema,
  MAX_FINDINGS,
  redTeamSchema,
  writerInput,
} from '../claude/deliverable-writer.ts'
import { type OpenAiEngineDeps, runOnDesk } from './desk-run.ts'
import { documentAnswerSchema } from './prompts/ask.ts'
import { deskRedTeamPrompt, deskWriterPrompt } from './prompts/desk.ts'

/** A draft that cites documents; with the lines of the estimate when the kind computes one. */
const draftSchemaOf = (request: DraftRequest): z.ZodType<DeliverableDraft> =>
  request.kind.calculation === 'pert'
    ? documentAnswerSchema.extend({ wbs: estimateDraftSchema.shape.wbs })
    : documentAnswerSchema

/** Slides that cite documents: the text a person reads is made from them by the code. */
const deckSchema = deckDraftSchema.extend({ citations: documentAnswerSchema.shape.citations })

export function createOpenAiDeliverableWriter(deps: OpenAiEngineDeps): DeliverableWriter {
  return {
    async draft(request) {
      const run = {
        task: 'write' as const,
        place: request.place,
        consulting: { access: request.desk, folder: request.projectFolder },
        systemPrompt: deskWriterPrompt(request),
        input: writerInput(request),
        onModel: request.onModel,
        onProgress: request.onProgress,
        signal: request.signal,
      }
      if (!request.deckOutline) {
        const { result, register } = await runOnDesk(deps, {
          ...run,
          schema: draftSchemaOf(request),
        })
        return { ...result, read: register }
      }
      const { result, register } = await runOnDesk(deps, { ...run, schema: deckSchema })
      return { ...result, text: '', read: register }
    },

    async correctKind(request) {
      const { result } = await runOnDesk(deps, {
        task: 'write',
        place: undefined,
        reads: false,
        systemPrompt: () => kindCorrectionPrompt(request.kind),
        input: request.words,
        schema: kindCorrectionSchema,
        signal: request.signal,
      })
      return result
    },

    async redTeam(request) {
      const { result } = await runOnDesk(deps, {
        task: 'review',
        place: request.place,
        systemPrompt: deskRedTeamPrompt(request.kind),
        input: request.text,
        schema: redTeamSchema,
        onModel: request.onModel,
        signal: request.signal,
      })
      const findings = [...result.findings]
        .sort(
          (a, b) =>
            RED_TEAM_SEVERITIES.indexOf(a.severity) - RED_TEAM_SEVERITIES.indexOf(b.severity),
        )
        .slice(0, MAX_FINDINGS)
      return { ...result, findings }
    },
  }
}
