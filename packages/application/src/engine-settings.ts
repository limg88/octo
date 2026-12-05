import {
  cleanEngineSettings,
  DomainError,
  type EngineSettings,
  type Identity,
  modelsNamed,
} from '@octo/domain'

/** Where the settings of the server engine are kept: one set, for the whole server. */
export interface EngineSettingsStore {
  load(): Promise<EngineSettings | null>
  save(settings: EngineSettings, by: Identity): Promise<void>
}

/** The models the provider serves now, as `GET {base}/models` lists them. */
export interface ModelCatalog {
  models(): Promise<string[]>
}

/** The settings as the page «Modello» shows them. */
export type EngineSettingsView = {
  /** Null until somebody saved them: the engine has no model yet. */
  settings: EngineSettings | null
  /** Whether who looks may change them. */
  editable: boolean
  /** The models the provider serves, for the menu; empty when it could not be asked. */
  models: string[]
  /** False when the provider is not configured or did not answer. */
  reachable: boolean
}

export type EngineSettingsDeps = {
  store: EngineSettingsStore
  /** Null when the server has no address or credential of a provider. */
  catalog: ModelCatalog | null
  /**
   * The ids of who may change the settings, as the organization's sign-in gives them (the object
   * id): an id never changes, an address can be given to somebody else.
   */
  admins: readonly string[]
  report?: (error: unknown) => void
}

export type EngineSettingsCase = {
  view(person: Identity): Promise<EngineSettingsView>
  /**
   * Keeps the settings sent once they hold and the provider serves every model they name
   * (`offers`).
   * Throws `access_denied`, `engine_settings_invalid`, `engine_not_configured` or
   * `engine_model_not_served`.
   */
  save(person: Identity, sent: unknown): Promise<EngineSettingsView>
}

/**
 * Whether a provider that lists these models serves this one: it is in the list, or the name
 * before its `/` is (a gateway lists `claude` and routes `claude/<model>` past its list). A
 * provider that lists nothing is taken on its word.
 */
function offers(listed: readonly string[], model: string): boolean {
  if (listed.length === 0 || listed.includes(model)) return true
  const slash = model.indexOf('/')
  return slash > 0 && listed.includes(model.slice(0, slash))
}

export function createEngineSettings(deps: EngineSettingsDeps): EngineSettingsCase {
  const admins = new Set(deps.admins.map((id) => id.trim().toLowerCase()).filter((id) => id !== ''))
  const isAdmin = (person: Identity): boolean =>
    person.id !== '' && admins.has(person.id.toLowerCase())

  async function served(): Promise<{ models: string[]; reachable: boolean }> {
    if (deps.catalog === null) return { models: [], reachable: false }
    try {
      return { models: await deps.catalog.models(), reachable: true }
    } catch (error) {
      deps.report?.(error)
      return { models: [], reachable: false }
    }
  }

  async function view(person: Identity): Promise<EngineSettingsView> {
    const [settings, catalog] = await Promise.all([deps.store.load(), served()])
    return { settings, editable: isAdmin(person), ...catalog }
  }

  return {
    view,
    async save(person, sent) {
      if (!isAdmin(person)) throw new DomainError('access_denied')
      const settings = cleanEngineSettings(sent)
      const { models, reachable } = await served()
      if (!reachable) throw new DomainError('engine_not_configured')
      const missing = modelsNamed(settings).filter((model) => !offers(models, model))
      if (missing.length > 0) throw new DomainError('engine_model_not_served', missing.join(', '))
      await deps.store.save(settings, person)
      return view(person)
    },
  }
}
