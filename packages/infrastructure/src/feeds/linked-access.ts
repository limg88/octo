import type { LinkedAccess, ServiceLinks } from '@octo/application'
import {
  BRAINY_SCOPE,
  BRAINY_TOOLS,
  createBrainy,
  createGalley,
  createLink,
  createMcpSession,
  GALLEY_SCOPE,
  GALLEY_TOOLS,
  type Link,
  type LinkState,
  type McpSession,
} from '@octo/connectors'
import { DomainError, type Identity, LINKED_SERVICES, type LinkedService } from '@octo/domain'
import {
  createBrainyMeetingSource,
  createBrainyWorkspace,
  createGalleyDocumentSource,
} from './brainy-meetings.ts'
import { feedFailure } from './connector-feed-reader.ts'

export type LinkedAccessOptions = {
  links: ServiceLinks
  /** The MCP endpoint of each service; a service with no address cannot be linked. */
  endpoints: Partial<Record<LinkedService, string>>
  /** Where a service sends the person back after the sign-in: an address of this server. */
  returnUrl: (service: LinkedService) => string
  fetch?: typeof fetch
}

/** What Octo asks of each service, and the only tools it ever calls there. */
const ASKED: Record<LinkedService, { scope: string; tools: readonly string[] }> = {
  brainy: { scope: BRAINY_SCOPE, tools: BRAINY_TOOLS },
  galley: { scope: GALLEY_SCOPE, tools: GALLEY_TOOLS },
}

function stateOf(kept: string | null): LinkState {
  if (kept === null) return {}
  try {
    return JSON.parse(kept) as LinkState
  } catch {
    // What is kept cannot be read: the person signs in again.
    return {}
  }
}

/**
 * Brainy and Galley as the people of Octo reach them: each with a sign-in of their own, kept
 * sealed by the server and renewed as it is used. A session lasts one piece of work.
 */
export function createLinkedAccess(options: LinkedAccessOptions): LinkedAccess {
  const { links, endpoints } = options
  const fetching = options.fetch ? { fetch: options.fetch } : {}

  const urlOf = (service: LinkedService): string => {
    const url = endpoints[service]
    if (!url) throw new DomainError('source_not_configured', service)
    return url
  }

  const linkOf = (service: LinkedService, person: Identity): Link =>
    createLink({
      serverUrl: urlOf(service),
      redirectUrl: options.returnUrl(service),
      scope: ASKED[service].scope,
      store: {
        load: async () => stateOf(await links.load(service, person.id)),
        save: (state) =>
          links.save(service, person, {
            state: JSON.stringify(state),
            linked: state.tokens !== undefined,
            pending: state.pending?.state || null,
          }),
      },
      ...fetching,
    })

  async function told<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await work()
    } catch (error) {
      throw feedFailure(error)
    }
  }

  async function during<Result>(
    service: LinkedService,
    person: Identity,
    work: (session: McpSession) => Promise<Result>,
  ): Promise<Result> {
    const session = createMcpSession({
      url: urlOf(service),
      tools: ASKED[service].tools,
      link: linkOf(service, person),
      ...fetching,
    })
    try {
      return await work(session)
    } finally {
      await session.close()
    }
  }

  return {
    available: () => LINKED_SERVICES.filter((service) => Boolean(endpoints[service])),

    begin: (service, person) => told(() => linkOf(service, person).begin()),

    async finish(service, state, code) {
      const person = await links.signingIn(service, state)
      if (person === null) throw new DomainError('feed_credential_refused', 'state')
      await told(() => linkOf(service, person).finish(code, state))
    },

    forget: (service, personId) => links.remove(service, personId),
    holders: (service) => links.holders(service),

    brainy: (person, work) =>
      during('brainy', person, (session) => {
        const brainy = createBrainy(session)
        return work({
          source: createBrainyMeetingSource(brainy),
          workspace: createBrainyWorkspace(brainy),
        })
      }),

    galley: (person, work) =>
      during('galley', person, (session) =>
        work(createGalleyDocumentSource(createGalley(session))),
      ),
  }
}
