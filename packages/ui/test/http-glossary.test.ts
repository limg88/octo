import { describe, expect, it } from 'vitest'
import { servedFor } from '../src/api.ts'
import { createHttpApi } from '../src/http-api.ts'

describe('the glossary of a project of the server, proposed by its model', () => {
  it('is asked in line, waited for, and read again with what was proposed', async () => {
    const asked: string[] = []
    const glossary = { entries: [], proposed: [{ heard: 'Boreal', right: 'Boreale' }] }
    const fetch = async (address: string | URL | Request, init?: RequestInit) => {
      const said = `${init?.method ?? 'GET'} ${String(address)}`
      asked.push(said)
      if (said.endsWith('/glossary/proposals')) return new Response('{"id":"a-1"}', { status: 202 })
      if (said.includes('/advice/')) {
        return new Response(JSON.stringify({ status: 'done', result: null, error: null }))
      }
      return new Response(JSON.stringify(glossary))
    }
    const signIn = { token: () => 't', onEnded: () => () => undefined } as never
    const api = createHttpApi({ origin: '', signIn, fetch, pollMs: 1 })

    expect(servedFor(api, 'aurora', 'proposeGlossary')).toBe(true)
    expect(await api.proposeGlossary('aurora')).toEqual({ ok: true, value: glossary })
    expect(asked).toEqual([
      'POST /api/projects/aurora/glossary/proposals',
      'GET /api/projects/aurora/advice/a-1',
      'GET /api/projects/aurora/glossary',
    ])
  })
})
