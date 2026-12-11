// The desk of the worker asked over HTTP, as Claude Code asks it: for the demos.
import type { DeskAccess } from '../../packages/application/src/index.ts'

/** One MCP request to the desk; the answer comes as one event of a stream. */
export async function asked(
  access: Pick<DeskAccess, 'url' | 'credential'>,
  method: string,
  params: Record<string, unknown> = {},
): Promise<{ status: number; result: Record<string, unknown> | null }> {
  const response = await fetch(access.url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${access.credential}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const data = (await response.text()).split('\n').find((line) => line.startsWith('data: '))
  const message = data ? (JSON.parse(data.slice('data: '.length)) as { result?: never }) : null
  return { status: response.status, result: message?.result ?? null }
}

export const namesOf = (result: Record<string, unknown> | null): string[] =>
  ((result?.tools ?? []) as { name: string }[]).map(({ name }) => name)
export const textOf = (result: Record<string, unknown> | null): string =>
  ((result?.content ?? []) as { text: string }[]).map(({ text }) => text).join('')
