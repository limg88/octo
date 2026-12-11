import type { EngineSettings, Identity } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createEngineSettings, type EngineSettingsStore } from '../src/index.ts'

const person = (email: string): Identity => ({
  id: `id-${email}`,
  username: email,
  email,
  name: email,
  tenant: 't',
})
const ADMIN = person('admin@example.com')
const PM = person('pm@example.com')

const sent = {
  standard: { model: 'small', effort: null },
  strong: { model: 'big', effort: 'high' },
  contextWindow: 128_000,
  prices: { small: { input: 0.5, output: 1.5 } },
  tasks: { ask: 'standard', write: 'strong', review: 'standard' },
}

function setup(models: (() => Promise<string[]>) | null = async () => ['small', 'big']) {
  let kept: EngineSettings | null = null
  const store: EngineSettingsStore = {
    load: async () => kept,
    save: async (settings) => {
      kept = settings
    },
  }
  const reported: unknown[] = []
  const settings = createEngineSettings({
    store,
    catalog: models === null ? null : { models },
    admins: ['ID-admin@example.com'],
    report: (error) => reported.push(error),
  })
  return { settings, reported, kept: () => kept }
}

describe('the settings of the server engine', () => {
  it('shows nothing set, the menu of the provider, and who may change it', async () => {
    const { settings } = setup()
    expect(await settings.view(PM)).toEqual({
      settings: null,
      editable: false,
      models: ['small', 'big'],
      reachable: true,
    })
    expect((await settings.view(ADMIN)).editable).toBe(true)
  })

  it('keeps settings whose models the provider serves', async () => {
    const { settings, kept } = setup()
    const view = await settings.save(ADMIN, sent)
    expect(view.settings?.tasks.review).toBe('standard')
    expect(kept()?.strong).toEqual({ model: 'big', effort: 'high' })
  })

  it('refuses a model the provider does not serve, and keeps nothing', async () => {
    const { settings, kept } = setup(async () => ['small'])
    await expect(settings.save(ADMIN, sent)).rejects.toMatchObject({
      code: 'engine_model_not_served',
      message: expect.stringContaining('big'),
    })
    expect(kept()).toBeNull()
  })

  it('takes a model named under one the provider lists, and any model of a provider that lists none', async () => {
    // A gateway lists `claude` and routes `claude/<model>` past its list.
    const routed = setup(async () => ['small', 'big/turbo', 'big'])
    const named = { ...sent, strong: { model: 'big/opus', effort: 'high' } }
    expect((await routed.settings.save(ADMIN, named)).settings?.strong?.model).toBe('big/opus')
    const silent = setup(async () => [])
    expect((await silent.settings.save(ADMIN, sent)).settings?.standard.model).toBe('small')
  })

  it('refuses who is not among the admins, and settings that do not hold', async () => {
    const { settings } = setup()
    await expect(settings.save(PM, sent)).rejects.toMatchObject({ code: 'access_denied' })
    // An address is not an id: who has the admin's address and another id is not the admin.
    const lookalike = { ...ADMIN, id: 'someone-else' }
    await expect(settings.save(lookalike, sent)).rejects.toMatchObject({ code: 'access_denied' })
    await expect(settings.save(person(''), sent)).rejects.toMatchObject({ code: 'access_denied' })
    await expect(settings.save(ADMIN, { ...sent, contextWindow: 10 })).rejects.toMatchObject({
      code: 'engine_settings_invalid',
    })
  })

  it('says the provider is not there when it is not configured or does not answer', async () => {
    const none = setup(null)
    expect((await none.settings.view(ADMIN)).reachable).toBe(false)
    await expect(none.settings.save(ADMIN, sent)).rejects.toMatchObject({
      code: 'engine_not_configured',
    })
    const down = setup(async () => {
      throw new Error('down')
    })
    expect(await down.settings.view(ADMIN)).toMatchObject({ reachable: false, models: [] })
    expect(down.reported).toHaveLength(1)
  })
})
