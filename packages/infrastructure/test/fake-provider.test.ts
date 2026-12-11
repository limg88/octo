import { afterEach, describe, expect, it } from 'vitest'
import {
  FAKE_PROVIDER_MODELS,
  type FakeProviderRequest,
  fakeProviderReply,
  startFakeProvider,
} from './support/fake-provider.ts'

const tool = (name: string, parameters: Record<string, unknown> = {}) => ({
  function: { name, parameters },
})
const ANSWER = tool('final_answer', {
  type: 'object',
  required: ['text', 'citations', 'missing'],
  properties: {
    text: { type: 'string' },
    citations: { type: 'array', items: { type: 'object' } },
    missing: { type: 'array', items: { type: 'string' } },
  },
})
const FOUND = [
  '## meeting:2026-11-18_sal-novembre',
  'SAL di novembre',
  '',
  '# SAL di novembre',
  'Il collaudo del magazzino parte il 12 gennaio 2027 nella sede di Bari. Poi altro.',
  '',
  '## document:offerta-aurora',
  'Offerta Aurora, p. 2',
  'Il corrispettivo complessivo è di 90.000 euro, in tre rate.',
].join('\n')
const argsOf = (reply: ReturnType<typeof fakeProviderReply>, at = 0) =>
  JSON.parse(reply.choices[0].message.tool_calls[at]?.function.arguments ?? '{}')
const asking = (question: string, extra: FakeProviderRequest['messages'] = []) => ({
  model: 'sim/standard',
  messages: [
    { role: 'system', content: 'Sei Octo.' },
    { role: 'user', content: question },
    ...extra,
  ],
  tools: [tool('search_project_texts'), tool('search_mail'), tool('read_text'), ANSWER],
})

describe('the fake provider of the simulations', () => {
  it('first searches with every search it is offered, asking what the person asked', () => {
    const reply = fakeProviderReply(asking('[lenta] Quando parte il collaudo?'))
    const calls = reply.choices[0].message.tool_calls
    expect(calls.map((call) => call.function.name)).toEqual(['search_project_texts', 'search_mail'])
    expect(argsOf(reply)).toEqual({ question: 'Quando parte il collaudo?' })
    expect(new Set(calls.map((call) => call.id)).size).toBe(2)
  })

  it('then answers with the first sentence of each text found, cited as a document', () => {
    const reply = fakeProviderReply(
      asking('Quando parte il collaudo?', [{ role: 'tool', content: FOUND }]),
    )
    expect(reply.choices[0].message.tool_calls[0]?.function.name).toBe('final_answer')
    const answer = argsOf(reply)
    expect(answer.citations).toEqual([
      {
        kind: 'document',
        n: 1,
        document: 'meeting:2026-11-18_sal-novembre',
        quote: 'Il collaudo del magazzino parte il 12 gennaio 2027 nella sede di Bari.',
      },
      {
        kind: 'document',
        n: 2,
        document: 'document:offerta-aurora',
        page: 2,
        quote: 'Il corrispettivo complessivo è di 90.000 euro, in tre rate.',
      },
    ])
    expect(answer.text).toContain('nella sede di Bari. [1]')
    expect(answer.text).toContain('nessun modello vero')
    expect(answer.missing).toEqual([])
  })

  it('says so when the searches gave nothing', () => {
    const answer = argsOf(
      fakeProviderReply(asking('Chi firma?', [{ role: 'tool', content: 'Nessun risultato.' }])),
    )
    expect(answer.citations).toEqual([])
    expect(answer.text).toContain('non trovo nulla')
    expect(answer.missing).toHaveLength(1)
  })

  it('fills any other final answer with the smallest value its schema accepts', () => {
    const verdict = tool('final_answer', {
      type: 'object',
      required: ['verdict', 'findings', 'score', 'done', 'note'],
      properties: {
        verdict: { enum: ['ready', 'fix_first'] },
        findings: { type: 'array', minItems: 1, items: { type: 'object', required: ['why'] } },
        score: { type: 'integer', exclusiveMinimum: 0 },
        done: { type: 'boolean' },
        note: { anyOf: [{ type: 'null' }, { type: 'string' }] },
        optional: { type: 'string' },
      },
    })
    const reply = fakeProviderReply({ model: 'sim/strong', messages: [], tools: [verdict] })
    expect(reply.model).toBe('sim/strong')
    expect(argsOf(reply)).toEqual({
      verdict: 'ready',
      findings: [{ why: 'simulato' }],
      score: 1,
      done: false,
      note: null,
    })
  })

  describe('as a server', () => {
    let close: (() => Promise<void>) | null = null
    afterEach(async () => {
      await close?.()
      close = null
    })
    const started = async () => {
      const provider = await startFakeProvider({ delayMs: 0, slowMs: 0 })
      close = provider.close
      const post = (body: unknown) =>
        fetch(`${provider.baseUrl}/chat/completions`, {
          method: 'POST',
          body: JSON.stringify(body),
        })
      return { ...provider, post }
    }

    it('lists its two models and answers a run', async () => {
      const provider = await started()
      const listed = (await (await fetch(`${provider.baseUrl}/models`)).json()) as {
        data: Array<{ id: string }>
      }
      expect(listed.data.map((model) => model.id)).toEqual([...FAKE_PROVIDER_MODELS])

      const answered = await provider.post(asking('Quando parte il collaudo?'))
      expect(answered.status).toBe(200)
      const reply = (await answered.json()) as ReturnType<typeof fakeProviderReply>
      expect(reply.choices[0].finish_reason).toBe('tool_calls')
    })

    it('fails when asked to, refuses what is not a request, and has nothing elsewhere', async () => {
      const provider = await started()
      expect((await provider.post(asking('[Errore] Quando?'))).status).toBe(500)
      expect((await provider.post('non una richiesta')).status).toBe(400)
      expect((await fetch(`${provider.baseUrl}/altro`)).status).toBe(404)
    })
  })
})
