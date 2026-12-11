import { describe, expect, it } from 'vitest'
import {
  cleanEngineSettings,
  cleanProjectTiers,
  DEFAULT_TIER_SETTINGS,
  MIN_CONTEXT_WINDOW,
  modelsNamed,
  tierOf,
} from '../src/index.ts'

const base = { standard: { model: ' small ' }, contextWindow: 32_000 }

describe('the settings of the server engine', () => {
  it('fills what is left out: no strong model, no prices, the default tiers', () => {
    const settings = cleanEngineSettings(base)
    expect(settings).toEqual({
      standard: { model: 'small', effort: null },
      strong: null,
      contextWindow: 32_000,
      prices: {},
      tasks: DEFAULT_TIER_SETTINGS,
    })
    expect(modelsNamed(settings)).toEqual(['small'])
    expect(tierOf(settings, 'write')).toEqual({ model: 'small', effort: null })
  })

  it('runs each task on its tier, the strong one when it has a model', () => {
    const settings = cleanEngineSettings({
      ...base,
      strong: { model: 'big', effort: 'high' },
      prices: { big: { input: 3, output: 15, cachedInput: 0.3 }, small: { input: 1, output: 2 } },
      tasks: { ask: 'strong' },
    })
    expect(tierOf(settings, 'ask').model).toBe('big')
    expect(tierOf(settings, 'review').model).toBe('big')
    expect(modelsNamed(settings)).toEqual(['small', 'big'])
    expect(settings.prices.big?.cachedInput).toBe(0.3)
    expect(settings.prices.small).toEqual({ input: 1, output: 2 })
  })

  it.each([
    ['not an object', 'x'],
    ['an array', []],
    ['no standard model', { contextWindow: 32_000 }],
    ['an empty model', { ...base, standard: { model: '  ' } }],
    ['a model name too long', { ...base, standard: { model: 'm'.repeat(201) } }],
    ['an unknown effort', { ...base, standard: { model: 'a', effort: 'max' } }],
    ['a small window', { ...base, contextWindow: MIN_CONTEXT_WINDOW - 1 }],
    ['a window that is not a number', { ...base, contextWindow: '32000' }],
    ['a window not whole', { ...base, contextWindow: 32_000.5 }],
    ['prices that are not a map', { ...base, prices: [] }],
    ['a price that is not a map', { ...base, prices: { a: 3 } }],
    ['a negative price', { ...base, prices: { a: { input: -1, output: 1 } } }],
    ['a price far too high', { ...base, prices: { a: { input: 1, output: 1e9 } } }],
    ['a bad cached price', { ...base, prices: { a: { input: 1, output: 1, cachedInput: 'x' } } }],
    [
      'too many prices',
      {
        ...base,
        prices: Object.fromEntries(
          Array.from({ length: 101 }, (_, i) => [`m${i}`, { input: 1, output: 1 }]),
        ),
      },
    ],
    ['tasks that are not a map', { ...base, tasks: 'strong' }],
    ['an unknown tier', { ...base, tasks: { ask: 'huge' } }],
    ['a strong tier that is not a map', { ...base, strong: 'big' }],
  ])('refuses %s', (_what, value) => {
    expect(() => cleanEngineSettings(value)).toThrow(/engine_settings_invalid/)
  })
})

describe('the tier a project chooses for each task', () => {
  it('keeps a tier it knows, and leaves to the server what it does not', () => {
    expect(cleanProjectTiers({ ask: 'strong', write: 'fortissimo', other: 'x' })).toEqual({
      ask: 'strong',
      write: null,
      review: null,
    })
    expect(cleanProjectTiers(null)).toEqual({ ask: null, write: null, review: null })
  })
})
