import { describe, expect, it } from 'vitest'
import { agentStatusOf } from '../src/agent-status.ts'

const SETTINGS = { standard: { model: 'modello-standard', effort: null } }

describe('whether the model of the server answers, as a page asks it', () => {
  it('is there once the server has a provider and somebody chose its model', async () => {
    const status = agentStatusOf({ load: async () => SETTINGS as never, provider: true })

    expect(await status(false)).toEqual({ available: true, version: 'modello-standard' })
    expect(await status(true)).toEqual({
      available: true,
      version: 'modello-standard',
      computes: true,
    })
  })

  it('is missing with no provider, or with no model chosen', async () => {
    const missing = { available: false, reason: 'not_installed' }
    const noProvider = agentStatusOf({ load: async () => SETTINGS as never, provider: false })
    const noModel = agentStatusOf({ load: async () => null, provider: true })

    expect(await noProvider(true)).toEqual(missing)
    expect(await noModel(true)).toEqual(missing)
  })
})
