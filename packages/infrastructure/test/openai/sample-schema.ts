// A shape of answer for the tests and the demos of the engine: a text and a count.
import { z } from 'zod'

export const sampleAnswer = z.object({ text: z.string(), citations: z.number() })

/** An answer that cites documents the tools of the run read, as on the server. */
export const citedAnswer = z.object({
  text: z.string(),
  citations: z.array(
    z.object({
      kind: z.literal('document'),
      n: z.number(),
      document: z.string(),
      page: z.number().optional(),
      quote: z.string(),
    }),
  ),
})
