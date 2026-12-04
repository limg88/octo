// Demo 104: the desk of the worker. A run of the model is given one connector, the desk, with a
// credential of its own; it sees the tools it was opened with and nothing else, and when the
// run ends the credential is dead. Asked here over HTTP, as Claude Code does.
// Usage: node demo/104-sportello-del-worker/demo.ts
import type { DeskAccess, DeskTool } from '../../packages/application/src/index.ts'
import { deskGrant } from '../../packages/infrastructure/src/claude/structured-run.ts'
import { startDeskServer } from '../../packages/infrastructure/src/index.ts'
import { ok, say, step } from '../lib/linked-stage.ts'

const UNAUTHORIZED = 401
const tool = (name: string, says: string): DeskTool => ({
  name,
  description: says,
  input: { type: 'object', properties: { question: { type: 'string' } } },
  call: async (input) => `${says}: «${String(input.question)}»`,
})

/** One MCP request to the desk; the answer comes as one event of a stream. */
async function asked(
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

const namesOf = (result: Record<string, unknown> | null): string[] =>
  ((result?.tools ?? []) as { name: string }[]).map(({ name }) => name)
const textOf = (result: Record<string, unknown> | null): string =>
  ((result?.content ?? []) as { text: string }[]).map(({ text }) => text).join('')

const desk = await startDeskServer()
try {
  step('Lo sportello si apre a due domande, ognuna con i suoi strumenti e la sua credenziale')
  const aurora = desk.open([tool('search_documents', 'Trovato nei documenti di Aurora')])
  const borea = desk.open([tool('read_transcript', 'Trascrizione di Borea')])
  say(`indirizzo: ${aurora.access.url}`)
  ok(new URL(aurora.access.url).hostname === '127.0.0.1', 'ascolta solo su questo computer')
  ok(aurora.access.credential !== borea.access.credential, 'le due credenziali sono diverse')

  step('La domanda di Aurora vede e usa solo ciò con cui è stata aperta')
  const listed = namesOf((await asked(aurora.access, 'tools/list')).result)
  say(`strumenti: ${listed.join(', ')}`)
  ok(listed.join() === 'search_documents', 'vede il suo strumento e non quello di Borea')
  const found = await asked(aurora.access, 'tools/call', {
    name: 'search_documents',
    arguments: { question: 'penali' },
  })
  say(textOf(found.result))
  ok(textOf(found.result).includes('penali'), 'lo strumento risponde')
  const other = await asked(aurora.access, 'tools/call', {
    name: 'read_transcript',
    arguments: { question: 'kickoff' },
  })
  ok(other.result?.isError === true, 'lo strumento di Borea le viene rifiutato')
  ok(!textOf(other.result).includes('Borea'), 'e nulla di Borea le arriva')

  step('Senza una credenziale viva non si passa')
  const wrong = await asked({ url: aurora.access.url, credential: 'inventata' }, 'tools/list')
  ok(wrong.status === UNAUTHORIZED, 'una credenziale inventata è rifiutata (401)')
  aurora.close()
  const after = await asked(aurora.access, 'tools/list')
  ok(after.status === UNAUTHORIZED, 'chiusa la domanda, la sua credenziale non vale più (401)')
  const still = namesOf((await asked(borea.access, 'tools/list')).result)
  ok(still.join() === 'read_transcript', 'la domanda di Borea continua a lavorare')

  step('Che cosa riceve Claude Code quando una domanda ha lo sportello')
  const base = { tools: ['Read', 'Grep', 'Glob'], allowed: ['Read', 'Grep', 'Glob'], more: [] }
  const grant = deskGrant(base, borea.access)
  say(`strumenti permessi: ${grant.allowed.join(', ')}`)
  ok(grant.allowed.includes('mcp__octo__read_transcript'), 'lo strumento dello sportello, per nome')
  ok(
    grant.connectors?.includes(borea.access.url) === true,
    'lo sportello come unico connettore (--mcp-config)',
  )
  ok(
    !grant.more.join(' ').includes(borea.access.credential),
    'la credenziale non sta fra gli argomenti del processo: viaggia in un file solo suo',
  )
  ok(
    !JSON.stringify(grant).includes('brainy') && !JSON.stringify(grant).includes('galley'),
    'nessun indirizzo e nessun token di Brainy o Galley arriva alla domanda',
  )
  ok(deskGrant(base, undefined) === base, 'senza sportello il lancio è quello di prima')
  borea.close()
  console.log('\nDemo 104 riuscita.')
} finally {
  await desk.close()
}
