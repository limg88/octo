import { DomainError } from './errors.ts'
import { MODEL_TASKS, MODEL_TIERS, type ModelTask, type ModelTier } from './models.ts'

/** How hard a reasoning model is asked to think, as OpenAI-compatible servers name it. */
export const MODEL_EFFORTS = ['minimal', 'low', 'medium', 'high'] as const
export type ModelEffort = (typeof MODEL_EFFORTS)[number]

/** The model of a tier, as the provider names it, and its effort; null: none is sent. */
export type TierChoice = { model: string; effort: ModelEffort | null }

/** What a model costs, in dollars per million tokens; cached input at its own price if it has one. */
export type ModelPrice = { input: number; output: number; cachedInput?: number }

/** Which tier each task of the model runs on. */
export type TierSettings = Record<ModelTask, ModelTier>

export const DEFAULT_TIER_SETTINGS: TierSettings = {
  ask: 'standard',
  write: 'strong',
  review: 'strong',
}

/**
 * How the server engine reaches the model, as who runs the server set it. The address and the
 * credential of the provider are not here: they are configuration of the server, never a row.
 */
export type EngineSettings = {
  standard: TierChoice
  /** Null: one model for everything, the standard one. */
  strong: TierChoice | null
  /** The context window of the models, in tokens: what a request carries is capped from it. */
  contextWindow: number
  /** By model as the provider names it; a model not listed is counted with no cost. */
  prices: Record<string, ModelPrice>
  tasks: TierSettings
}

export const MIN_CONTEXT_WINDOW = 8_000
export const MAX_CONTEXT_WINDOW = 10_000_000
const MAX_MODEL_NAME_CHARS = 200
const MAX_PRICED_MODELS = 100
/** Far above what any model costs per million tokens: a typo, not a price. */
const MAX_PRICE_PER_MILLION = 10_000

const invalid = (what: string): never => {
  throw new DomainError('engine_settings_invalid', what)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function modelName(value: unknown, what: string): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (name === '' || name.length > MAX_MODEL_NAME_CHARS) invalid(what)
  return name
}

function tierChoice(value: unknown, what: string): TierChoice {
  if (!isRecord(value)) return invalid(what)
  const effort = value.effort ?? null
  if (effort !== null && !MODEL_EFFORTS.includes(effort as ModelEffort)) invalid(`${what}.effort`)
  return { model: modelName(value.model, `${what}.model`), effort: effort as ModelEffort | null }
}

const priceValue = (value: unknown, what: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return invalid(what)
  if (value > MAX_PRICE_PER_MILLION) invalid(what)
  return value
}

function prices(value: unknown): Record<string, ModelPrice> {
  if (value === undefined || value === null) return {}
  if (!isRecord(value)) return invalid('prices')
  const entries = Object.entries(value)
  if (entries.length > MAX_PRICED_MODELS) invalid('prices')
  const kept: Record<string, ModelPrice> = {}
  for (const [model, price] of entries) {
    const name = modelName(model, 'prices')
    if (!isRecord(price)) return invalid(`prices.${name}`)
    kept[name] = {
      input: priceValue(price.input, `prices.${name}.input`),
      output: priceValue(price.output, `prices.${name}.output`),
      ...(price.cachedInput === undefined || price.cachedInput === null
        ? {}
        : { cachedInput: priceValue(price.cachedInput, `prices.${name}.cachedInput`) }),
    }
  }
  return kept
}

function tasks(value: unknown): TierSettings {
  if (value === undefined || value === null) return { ...DEFAULT_TIER_SETTINGS }
  if (!isRecord(value)) return invalid('tasks')
  const kept = { ...DEFAULT_TIER_SETTINGS }
  for (const task of MODEL_TASKS) {
    const tier = value[task]
    if (tier === undefined) continue
    if (!MODEL_TIERS.includes(tier as ModelTier)) invalid(`tasks.${task}`)
    kept[task] = tier as ModelTier
  }
  return kept
}

/** Settings as they were sent or kept; throws `engine_settings_invalid` naming what is wrong. */
export function cleanEngineSettings(value: unknown): EngineSettings {
  if (!isRecord(value)) return invalid('settings')
  const window = value.contextWindow
  if (
    typeof window !== 'number' ||
    !Number.isInteger(window) ||
    window < MIN_CONTEXT_WINDOW ||
    window > MAX_CONTEXT_WINDOW
  ) {
    invalid('contextWindow')
  }
  const strong =
    value.strong === undefined || value.strong === null ? null : tierChoice(value.strong, 'strong')
  return {
    standard: tierChoice(value.standard, 'standard'),
    strong,
    contextWindow: window as number,
    prices: prices(value.prices),
    tasks: tasks(value.tasks),
  }
}

/** The models the settings name: each must be served by the provider before they are kept. */
export const modelsNamed = (settings: EngineSettings): string[] => [
  ...new Set([settings.standard.model, ...(settings.strong ? [settings.strong.model] : [])]),
]

/** The tier a project chooses for each task; null: the one the server set. */
export type ProjectTiers = Record<ModelTask, ModelTier | null>

/** A project's tiers as they were kept or sent: a tier not known is the server's. */
export function cleanProjectTiers(value: unknown): ProjectTiers {
  const given =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const tierAt = (task: ModelTask): ModelTier | null =>
    MODEL_TIERS.find((tier) => tier === given[task]) ?? null
  return Object.fromEntries(MODEL_TASKS.map((task) => [task, tierAt(task)])) as ProjectTiers
}

/** The tier a task runs on; a strong tier with no model of its own is the standard one. */
export function tierOf(settings: EngineSettings, task: ModelTask): TierChoice {
  return settings.tasks[task] === 'strong' && settings.strong ? settings.strong : settings.standard
}
