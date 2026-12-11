import type { AgentStatus } from '@octo/application'
import type { EngineSettings } from '@octo/domain'

export type AgentStatusDeps = {
  /** The settings of the engine as they were saved; null: nobody chose its model yet. */
  load: () => Promise<Pick<EngineSettings, 'standard'> | null>
  /** Whether the server has the address of a provider. */
  provider: boolean
}

/**
 * Whether the model of the server answers, as the pages ask it of the desktop app's Claude: there
 * once the server has a provider and its model was chosen, named by its standard model.
 */
export function agentStatusOf(deps: AgentStatusDeps) {
  return async (computes: boolean): Promise<AgentStatus> => {
    const settings = deps.provider ? await deps.load() : null
    if (settings === null) return { available: false, reason: 'not_installed' }
    const version = settings.standard.model
    return computes ? { available: true, version, computes } : { available: true, version }
  }
}
