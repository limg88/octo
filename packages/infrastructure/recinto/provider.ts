// The provider the stop tests are paid to, read from the environment of who runs them.
// Never written anywhere: OCTO_LLM_API_KEY is set by the person, OCTO_LLM_BASE_URL is optional.
// OCTO_LLM_OAUTH_TOKEN is the token of a person's subscription (`claude setup-token`): good for
// the stop tests only, where deploy/prove/claude-subscription.sh hands it to Claude Code.
import type { ProviderAccess } from '../src/index.ts'

export const PROVIDER_KEY_VARIABLE = 'OCTO_LLM_API_KEY'
export const PROVIDER_ADDRESS_VARIABLE = 'OCTO_LLM_BASE_URL'
export const SUBSCRIPTION_TOKEN_VARIABLE = 'OCTO_LLM_OAUTH_TOKEN'

export type CredentialKind = 'provider' | 'subscription'

/** The provider of the environment, or null when no credential was set: then the seat is used. */
export function providerOf(env: Record<string, string | undefined>): ProviderAccess | null {
  const apiKey = env[PROVIDER_KEY_VARIABLE]
  if (!apiKey) return null
  return { apiKey, baseUrl: env[PROVIDER_ADDRESS_VARIABLE] ?? null }
}

/** Who pays the run: the provider by use, a person's subscription, or nobody yet. */
export function credentialKindOf(env: Record<string, string | undefined>): CredentialKind | null {
  if (env[PROVIDER_KEY_VARIABLE]) return 'provider'
  return env[SUBSCRIPTION_TOKEN_VARIABLE] ? 'subscription' : null
}
