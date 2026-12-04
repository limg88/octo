// Demo 109: the loop of tools of the server engine, against a fake OpenAI-compatible server that
// plays a script. The model asks a tool twice, answers in prose, is asked for final_answer, gives
// an answer out of shape, is repaired once. No real model is reached.
// Usage: node demo/109-ciclo-openai/demo.ts
import type { DeskTool } from '../../packages/application/src/index.ts'
import {
  createChatClient,
  FINAL_ANSWER_TOOL,
  runTools,
} from '../../packages/infrastructure/src/index.ts'
import {
  callsTool,
  startFakeOpenAi,
  writes,
} from '../../packages/infrastructure/test/openai/fake-openai.ts'
import { sampleAnswer } from '../../packages/infrastructure/test/openai/sample-schema.ts'
import { ok, say, step } from '../lib/steps.ts'

const fake = await startFakeOpenAi({
  models: ['modello-standard', 'modello-forte'],
  script: [
    callsTool('search_documents', { question: 'penali per ritardo' }),
    callsTool('search_documents', { question: 'data di consegna' }),
    writes('Le penali sono dello 0,5% per settimana.'),
    callsTool(FINAL_ANSWER_TOOL, { text: 'Penale 0,5% a settimana [1]' }),
    callsTool(FINAL_ANSWER_TOOL, { text: 'Penale 0,5% a settimana [1]', citations: 1 }),
  ],
})

type SentBody = { model?: string; tool_choice?: { function?: { name?: string } } | string }

try {
  step('Il server finto e i suoi modelli')
  const client = createChatClient({ baseUrl: fake.url, apiKey: 'chiave-di-prova' })
  const models = await client.models()
  say(`modelli: ${models.join(', ')}`)
  ok(models.includes('modello-forte'), 'GET /models dà il menu dei modelli')

  step('Una corsa con uno strumento del banco')
  const asked: string[] = []
  const search: DeskTool = {
    name: 'search_documents',
    description: 'Cerca nei documenti del progetto.',
    input: { type: 'object', properties: { question: { type: 'string' } } },
    call: async (input) => {
      asked.push(String(input.question))
      return 'Contratto Aurora, p. 4: «penale dello 0,5% per ogni settimana di ritardo»'
    },
  }
  const output = await runTools(
    {
      client,
      tiers: {
        standard: { model: 'modello-standard', effort: null },
        strong: { model: 'modello-forte', effort: 'high' },
      },
      contextWindow: 128_000,
      prices: { 'fake-model': { input: 3, output: 15 } },
    },
    {
      input: 'Quali penali prevede il contratto?',
      systemPrompt: 'Rispondi con le fonti.',
      schema: sampleAnswer,
      tools: [search],
      tier: 'strong',
      onProgress: (progress) => say(`avanzamento: ${progress.kind} «${progress.target}»`),
      onUsage: (usage) =>
        say(
          `uso: ${usage.inputTokens} token in ingresso, ${usage.outputTokens} in uscita, costo $${usage.costUsd?.toFixed(6)}`,
        ),
    },
  )
  ok(asked.length === 2, 'lo strumento è stato chiamato due volte dal worker, non dal modello')
  ok(output.citations === 1, 'la risposta riparata rispetta lo schema')
  const bodies = fake.requests.filter((r) => r.method === 'POST').map((r) => r.body as SentBody)
  ok(bodies[0]?.model === 'modello-forte', 'il livello strong sceglie il modello forte')
  const forced = bodies[3]?.tool_choice
  ok(
    typeof forced === 'object' && forced.function?.name === FINAL_ANSWER_TOOL,
    'dopo la prosa, final_answer è imposta con tool_choice',
  )
  ok(
    bodies.length === 5,
    'cinque richieste: due strumenti, prosa, risposta fuori forma, riparazione',
  )
  console.log('\nDemo 109 riuscita.')
} finally {
  await fake.close()
}
