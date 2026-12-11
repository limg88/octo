import type { OctoApi } from './api.ts'

/** What is asked of Claude: while one of these runs for a project, its section says so. */
const AGENT_CALLS = [
  'ask',
  'runScripted',
  'correctScripted',
  'startDeliverable',
  'reviseDeliverable',
  'correctKind',
  'commentDashboard',
  'draftReminder',
  'evaluateToday',
  'closeToday',
  'proposeRisks',
] as const satisfies ReadonlyArray<keyof OctoApi>

type AgentCall = (projectId: string, ...rest: never[]) => Promise<unknown>

/**
 * The same api, telling when Claude starts working for a project and when its last request for
 * that project ends. An object standing on the api, not a copy of what it lists: what the bridge
 * exposes is frozen and cannot be wrapped, and the api over HTTP answers by name operations it
 * does not list.
 */
export function watchedApi(
  api: OctoApi,
  onBusy: (projectId: string, busy: boolean) => void,
): OctoApi {
  const running = new Map<string, number>()
  const watched: OctoApi = Object.create(api)
  for (const name of AGENT_CALLS) {
    const call = api[name] as AgentCall
    const watching = async (projectId: string, ...rest: never[]) => {
      const before = running.get(projectId) ?? 0
      running.set(projectId, before + 1)
      if (before === 0) onBusy(projectId, true)
      try {
        return await call(projectId, ...rest)
      } finally {
        const left = (running.get(projectId) ?? 1) - 1
        running.set(projectId, left)
        if (left === 0) onBusy(projectId, false)
      }
    }
    // Defined, not assigned: a name of a frozen object cannot be assigned on what stands on it.
    Object.defineProperty(watched, name, { value: watching })
  }
  return watched
}
