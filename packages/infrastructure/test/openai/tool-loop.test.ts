import type { AgentProgress, AgentUsage, DeskTool } from '@octo/application'
import { DomainError } from '@octo/domain'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  createChatClient,
  cutToolOutput,
  type EngineConfig,
  FINAL_ANSWER_TOOL,
  MAX_TOOL_ROUNDS,
  runTools,
  toolOutputCap,
  trimHistory,
  usageWithCost,
} from '../../src/index.ts'
import { callsTool, type FakeOpenAi, startFakeOpenAi, writes } from './fake-openai.ts'

const schema = z.object({ text: z.string(), n: z.number() })
let fake: FakeOpenAi | null = null

afterEach(async () => {
  await fake?.close()
  fake = null
})

async function engine(
  script: Parameters<typeof startFakeOpenAi>[0]['script'],
  more: Partial<EngineConfig> = {},
  requestTimeoutMs?: number,
): Promise<EngineConfig> {
  fake = await startFakeOpenAi({ script, models: ['small', 'big'] })
  return {
    client: createChatClient({
      baseUrl: fake.url,
      apiKey: 'test-key',
      ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs }),
    }),
    tiers: { standard: { model: 'small', effort: null }, strong: { model: 'big', effort: 'high' } },
    contextWindow: 10_000,
    prices: { 'fake-model': { input: 1, output: 2, cachedInput: 0.5 } },
    ...more,
  }
}

const searchTool = (seen: Array<Record<string, unknown>>, text = 'found it'): DeskTool => ({
  name: 'search_documents',
  description: 'Searches.',
  input: { type: 'object', properties: { question: { type: 'string' } } },
  kind: 'searching',
  call: async (input) => {
    seen.push(input)
    return text
  },
})

type Sent = {
  model: string
  reasoning_effort?: string
  tool_choice: unknown
  messages: Array<{ role: string; content: string }>
  tools: Array<{
    function: {
      name: string
      parameters: { properties: Record<string, { type: string }>; $schema?: string }
    }
  }>
}

const sent = (index: number) => fake?.requests[index]?.body as Sent

describe('the loop of tools on an OpenAI-compatible server', () => {
  it('takes an answer given at once, with the schema as the parameters of final_answer', async () => {
    const config = await engine([callsTool(FINAL_ANSWER_TOOL, { text: 'ciao', n: 1 })])
    let usage: AgentUsage | null = null
    let model = ''
    const output = await runTools(config, {
      input: 'domanda',
      systemPrompt: 'regole',
      schema,
      tools: [],
      tier: 'standard',
      onUsage: (used) => {
        usage = used
      },
      onModel: (named) => {
        model = named
      },
    })
    expect(output).toEqual({ text: 'ciao', n: 1 })
    expect(model).toBe('fake-model')
    expect(usage).toEqual({
      inputTokens: 100,
      outputTokens: 10,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      costUsd: (100 * 1 + 10 * 2) / 1_000_000,
    })
    const first = sent(0)
    expect(fake?.requests[0]?.auth).toBe('Bearer test-key')
    expect(first.model).toBe('small')
    expect(first.reasoning_effort).toBeUndefined()
    expect(first.messages).toEqual([
      { role: 'system', content: 'regole' },
      { role: 'user', content: 'domanda' },
    ])
    const final = first.tools.find((tool) => tool.function.name === FINAL_ANSWER_TOOL)
    expect(final?.function.parameters.properties.n?.type).toBe('number')
    expect(final?.function.parameters.$schema).toBeUndefined()
  })

  it('calls the tools over several rounds and tells each call as progress', async () => {
    const config = await engine([
      callsTool('search_documents', { question: 'penali' }),
      callsTool('search_documents', { question: 'scadenze' }),
      callsTool(FINAL_ANSWER_TOOL, { text: 'fatto', n: 2 }),
    ])
    const seen: Array<Record<string, unknown>> = []
    const progress: AgentProgress[] = []
    const output = await runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [searchTool(seen)],
      tier: 'strong',
      onProgress: (step) => progress.push(step),
    })
    expect(output.n).toBe(2)
    expect(seen).toEqual([{ question: 'penali' }, { question: 'scadenze' }])
    expect(progress).toEqual([
      { kind: 'searching', target: 'penali' },
      { kind: 'searching', target: 'scadenze' },
    ])
    expect(sent(0).model).toBe('big')
    expect(sent(0).reasoning_effort).toBe('high')
    const third = sent(2).messages
    expect(third.filter((m) => m.role === 'tool').map((m) => m.content)).toEqual([
      'found it',
      'found it',
    ])
  })

  it('uses standard for strong when strong has no model of its own', async () => {
    const config = await engine([callsTool(FINAL_ANSWER_TOOL, { text: 'x', n: 0 })], {
      tiers: { standard: { model: 'small', effort: 'low' }, strong: null },
    })
    await runTools(config, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'strong' })
    expect(sent(0).model).toBe('small')
    expect(sent(0).reasoning_effort).toBe('low')
  })

  it('tells the model arguments that are not JSON, unknown tools and tools that fail', async () => {
    const failing: DeskTool = {
      name: 'broken',
      description: 'Fails.',
      input: { type: 'object' },
      call: async () => {
        throw new Error('Galley is down')
      },
    }
    const config = await engine([
      callsTool('search_documents', '{not json'),
      callsTool('nowhere', {}),
      callsTool('broken', {}),
      callsTool('search_documents', '[1,2]'),
      callsTool(FINAL_ANSWER_TOOL, { text: 'ok', n: 3 }),
    ])
    const seen: Array<Record<string, unknown>> = []
    await runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [searchTool(seen), failing],
      tier: 'standard',
    })
    expect(seen).toEqual([])
    const told = sent(4)
      .messages.filter((m) => m.role === 'tool')
      .map((m) => m.content)
    expect(told[0]).toMatch(/not a JSON object/)
    expect(told[1]).toMatch(/no tool named nowhere/)
    expect(told[2]).toMatch(/could not read: Galley is down/)
    expect(told[3]).toMatch(/not a JSON object/)
  })

  it('asks for final_answer when the model writes instead of answering', async () => {
    const config = await engine([
      writes('Ecco la risposta in prosa'),
      callsTool(FINAL_ANSWER_TOOL, { text: 'in forma', n: 4 }),
    ])
    const output = await runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [],
      tier: 'standard',
    })
    expect(output.text).toBe('in forma')
    // The choice is left to the model by saying nothing: a strict server refuses what it need not read.
    expect(sent(0).tool_choice).toBeUndefined()
    // Asked in words, in the same request as before: nothing a server may refuse or not read.
    expect(sent(1).tool_choice).toBeUndefined()
    expect(sent(1).tools).toEqual(sent(0).tools)
    expect(sent(1).messages.at(-1)).toEqual({
      role: 'user',
      content: `Give your answer now, by calling ${FINAL_ANSWER_TOOL}.`,
    })
  })

  it('repairs an answer out of shape once, then gives up', async () => {
    const repaired = await engine([
      callsTool(FINAL_ANSWER_TOOL, { text: 'manca n' }),
      callsTool(FINAL_ANSWER_TOOL, { text: 'riparata', n: 5 }),
    ])
    const output = await runTools(repaired, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [],
      tier: 'standard',
    })
    expect(output.n).toBe(5)
    const repair = sent(1).messages.at(-1)
    expect(repair?.role).toBe('tool')
    expect(repair?.content).toMatch(/does not have the shape asked/)
    await fake?.close()

    const broken = await engine([
      callsTool(FINAL_ANSWER_TOOL, { text: 'manca n' }),
      callsTool(FINAL_ANSWER_TOOL, '{"text": 1}'),
    ])
    await expect(
      runTools(broken, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' }),
    ).rejects.toMatchObject({ code: 'agent_output_invalid' })
  })

  it.each([
    [401, 'agent_not_signed_in'],
    [403, 'agent_not_signed_in'],
    [429, 'agent_limit_reached'],
    [500, 'agent_failed'],
    [503, 'agent_failed'],
  ])('maps HTTP %i to %s', async (status, code) => {
    const config = await engine([{ status, body: { error: { message: 'no' } } }])
    await expect(
      runTools(config, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' }),
    ).rejects.toMatchObject({ code })
  })

  it.each(['length', 'content_filter'])('fails a choice that ended by %s', async (finish) => {
    const config = await engine([writes('cut', finish)])
    await expect(
      runTools(config, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' }),
    ).rejects.toMatchObject({ code: 'agent_failed' })
  })

  it('fails an answer with no choice', async () => {
    const config = await engine([{ body: { choices: [] } }])
    await expect(
      runTools(config, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' }),
    ).rejects.toMatchObject({ code: 'agent_failed' })
  })

  it('is cancelled when who asked gives up, and fails a request that takes too long', async () => {
    const config = await engine([{ hang: true }])
    const controller = new AbortController()
    const asked = runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [],
      tier: 'standard',
      signal: controller.signal,
    })
    setTimeout(() => controller.abort(), 50)
    await expect(asked).rejects.toMatchObject({ code: 'agent_cancelled' })
    await fake?.close()

    const slow = await engine([{ hang: true }], {}, 50)
    await expect(
      runTools(slow, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' }),
    ).rejects.toMatchObject({ code: 'agent_failed' })
  })

  it('does not start a run already cancelled', async () => {
    const config = await engine([])
    const controller = new AbortController()
    controller.abort()
    await expect(
      runTools(config, {
        input: 'q',
        systemPrompt: 's',
        schema,
        tools: [],
        tier: 'standard',
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(DomainError)
    expect(fake?.requests).toHaveLength(0)
  })

  it('forces the answer on the last round and fails past the ceiling', async () => {
    const seen: Array<Record<string, unknown>> = []
    const config = await engine(
      Array.from({ length: MAX_TOOL_ROUNDS }, () =>
        callsTool('search_documents', { question: 'x' }),
      ),
    )
    await expect(
      runTools(config, {
        input: 'q',
        systemPrompt: 's',
        schema,
        tools: [searchTool(seen)],
        tier: 'standard',
      }),
    ).rejects.toMatchObject({ code: 'agent_failed' })
    // The last request is the same as the others, and what it read last says it is the last.
    const last = sent(MAX_TOOL_ROUNDS - 1)
    expect(last.tool_choice).toBeUndefined()
    expect(last.tools).toEqual(sent(0).tools)
    expect(last.messages.at(-1)?.content).toMatch(/found it\n\n\[This was the last reading/)
    // Only in what is sent: the request before it carries no such line.
    expect(JSON.stringify(sent(MAX_TOOL_ROUNDS - 2).messages)).not.toContain('last reading')
  })

  it('cuts what a tool gives back to its share of the window', async () => {
    const config = await engine([
      callsTool('search_documents', { question: 'tutto' }),
      callsTool(FINAL_ANSWER_TOOL, { text: 'ok', n: 0 }),
    ])
    const long = 'a'.repeat(toolOutputCap(config.contextWindow) * 2)
    await runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [searchTool([], long)],
      tier: 'standard',
    })
    const told = sent(1).messages.find((m) => m.role === 'tool')?.content as string
    expect(told.length).toBe(toolOutputCap(config.contextWindow))
    expect(told).toMatch(/cut: the output was longer/)
  })
})

describe('caps and costs', () => {
  it('cuts nothing that fits', () => {
    expect(cutToolOutput('short', 100)).toBe('short')
  })

  it('drops the oldest outputs of tools when the history passes its share', () => {
    const messages = [
      { role: 'system' as const, content: 's'.repeat(10) },
      { role: 'user' as const, content: 'u'.repeat(10) },
      { role: 'tool' as const, tool_call_id: '1', content: 'a'.repeat(3000) },
      { role: 'tool' as const, tool_call_id: '2', content: 'b'.repeat(3000) },
    ]
    trimHistory(messages, 2000)
    expect(messages[0]?.content).toHaveLength(10)
    expect(messages[2]?.content).toMatch(/output dropped/)
    expect(messages[3]?.content).toHaveLength(3000)
  })

  it('counts the cache apart and prices it, or says nothing when the model has no price', () => {
    const tokens = {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheWriteTokens: 0,
      cacheReadTokens: 2_000_000,
    }
    expect(
      usageWithCost(tokens, 'm', { m: { input: 1, output: 2, cachedInput: 0.25 } }).costUsd,
    ).toBe(3.5)
    expect(usageWithCost(tokens, 'm', { m: { input: 1, output: 2 } }).costUsd).toBe(5)
    expect(usageWithCost(tokens, 'other', {}).costUsd).toBeNull()
  })

  it('reads the cached tokens of an answer and the models of the server', async () => {
    const config = await engine([
      {
        body: {
          model: 'fake-model',
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    id: 'c',
                    type: 'function',
                    function: { name: FINAL_ANSWER_TOOL, arguments: '{"text":"t","n":1}' },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
          usage: {
            prompt_tokens: 1000,
            completion_tokens: 100,
            prompt_tokens_details: { cached_tokens: 400 },
          },
        },
      },
    ])
    let usage: AgentUsage | null = null
    await runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [],
      tier: 'standard',
      onUsage: (used) => {
        usage = used
      },
    })
    expect(usage).toMatchObject({ inputTokens: 600, cacheReadTokens: 400, outputTokens: 100 })
    expect(await config.client.models()).toEqual(['small', 'big'])
  })

  it('prices a model the provider names by another name as the one that was chosen', async () => {
    const config = await engine(
      [callsTool(FINAL_ANSWER_TOOL, { text: 'ciao', n: 1 }, 'small-2026-01-01')],
      { prices: { small: { input: 3, output: 4 } } },
    )
    let usage: AgentUsage | null = null
    await runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [],
      tier: 'standard',
      onUsage: (used) => {
        usage = used
      },
    })
    expect(usage).toMatchObject({ costUsd: (100 * 3 + 10 * 4) / 1_000_000 })
  })

  it('tells what a run used even when it fails after the model answered', async () => {
    const config = await engine([
      callsTool(FINAL_ANSWER_TOOL, { text: 'ciao' }),
      callsTool(FINAL_ANSWER_TOOL, { text: 'ciao' }),
    ])
    const told: AgentUsage[] = []
    await expect(
      runTools(config, {
        input: 'q',
        systemPrompt: 's',
        schema,
        tools: [],
        tier: 'standard',
        onUsage: (used) => told.push(used),
      }),
    ).rejects.toMatchObject({ code: 'agent_output_invalid' })
    expect(told).toEqual([
      {
        inputTokens: 200,
        outputTokens: 20,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        costUsd: (200 * 1 + 20 * 2) / 1_000_000,
      },
    ])
  })

  it('tells what the calls that came back used when the run is stopped during a later one', async () => {
    const config = await engine([writes('prosa'), { hang: true }])
    const controller = new AbortController()
    const told: AgentUsage[] = []
    const asked = runTools(config, {
      input: 'q',
      systemPrompt: 's',
      schema,
      tools: [],
      tier: 'standard',
      signal: controller.signal,
      onUsage: (used) => told.push(used),
    })
    setTimeout(() => controller.abort(), 100)
    await expect(asked).rejects.toMatchObject({ code: 'agent_cancelled' })
    expect(told).toEqual([
      {
        inputTokens: 50,
        outputTokens: 5,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        costUsd: (50 * 1 + 5 * 2) / 1_000_000,
      },
    ])
  })

  it('tells no use of a run the provider never answered', async () => {
    const config = await engine([{ status: 500, body: { error: { message: 'down' } } }])
    const told: AgentUsage[] = []
    await expect(
      runTools(config, {
        input: 'q',
        systemPrompt: 's',
        schema,
        tools: [],
        tier: 'standard',
        onUsage: (used) => told.push(used),
      }),
    ).rejects.toMatchObject({ code: 'agent_failed' })
    expect(told).toEqual([])
  })

  it('gives up on a model that writes again once asked to answer in shape', async () => {
    const config = await engine([writes('prosa'), writes('ancora prosa'), writes('mai letta')])
    await expect(
      runTools(config, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' }),
    ).rejects.toMatchObject({ code: 'agent_output_invalid' })
    expect(fake?.requests).toHaveLength(2)
  })

  it('sends no credential to a server that asks for none', async () => {
    fake = await startFakeOpenAi({ script: [], models: ['small'] })
    const client = createChatClient({ baseUrl: fake.url, apiKey: null })
    expect(await client.models()).toEqual(['small'])
    expect(fake.requests[0]?.auth).toBe('')
  })

  it('never sends back an answer of the model that says nothing and calls nothing', async () => {
    const config = await engine([
      {
        body: {
          model: 'fake-model',
          choices: [{ message: { content: null }, finish_reason: 'stop' }],
        },
      },
      callsTool(FINAL_ANSWER_TOOL, { text: 'ciao', n: 1 }),
    ])
    await runTools(config, { input: 'q', systemPrompt: 's', schema, tools: [], tier: 'standard' })
    expect(sent(1).messages.map(({ role }) => role)).toEqual(['system', 'user', 'user'])
  })

  it('fails when the server cannot be reached', async () => {
    const client = createChatClient({ baseUrl: 'http://127.0.0.1:9', apiKey: 'k' })
    await expect(client.models()).rejects.toMatchObject({ code: 'agent_failed' })
  })
})
