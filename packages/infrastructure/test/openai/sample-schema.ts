// A shape of answer for the tests and the demos of the engine: a text and a count.
import { z } from 'zod'

export const sampleAnswer = z.object({ text: z.string(), citations: z.number() })
