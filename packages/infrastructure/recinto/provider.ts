// The provider the stop tests are paid to, read from the environment of who runs them.
// Never written anywhere: OCTO_LLM_API_KEY is set by the person, OCTO_LLM_BASE_URL is optional.
import type { ProviderAccess } from '../src/index.ts'

export const PROVIDER_KEY_VARIABLE = 'OCTO_LLM_API_KEY'
export const PROVIDER_ADDRESS_VARIABLE = 'OCTO_LLM_BASE_URL'

/** The provider of the environment, or null when no credential was set: then the seat is used. */
export function providerOf(env: Record<string, string | undefined>): ProviderAccess | null {
  const apiKey = env[PROVIDER_KEY_VARIABLE]
  if (!apiKey) return null
  return { apiKey, baseUrl: env[PROVIDER_ADDRESS_VARIABLE] ?? null }
}
