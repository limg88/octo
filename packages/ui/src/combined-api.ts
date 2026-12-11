import type { Project } from '@octo/domain'
import type { OctoApi, ServerBridge } from './api.ts'

/** What tells a project of the server from one of this computer, in the ids the interface uses. */
const SHARED = 'server:'
export const isSharedId = (projectId: string): boolean => projectId.startsWith(SHARED)

type Listener = (projectId: string, ...rest: unknown[]) => void
type Operation = (...given: unknown[]) => unknown

/**
 * The api of the desktop app when its organization has a server: the projects of this computer
 * and, beside them, those shared on the server. Whatever is asked of a shared project goes to
 * the server; everything else, and what is of no project, stays with this computer.
 */
export function createCombinedApi(local: OctoApi, server: OctoApi): OctoApi {
  const listed = (project: Project): Project => ({
    ...project,
    id: `${SHARED}${project.id}`,
    shared: true,
  })
  const combined: Partial<OctoApi> = {
    async listProjects() {
      const here = await local.listProjects()
      if (!here.ok) return here
      const there = await server.listProjects()
      // A server that does not answer takes nothing away from the projects of this computer.
      return { ok: true, value: [...here.value, ...(there.ok ? there.value.map(listed) : [])] }
    },
  }
  // What a desktop window is given of this computer is frozen: a proxy of it could answer nothing
  // but its own operations. The proxy stands on an object of its own and reads from both.
  return new Proxy({} as OctoApi, {
    get(_own, name: string | symbol) {
      // What neither has is not an operation: asked `then`, the api must not seem a promise,
      // or whoever waits for it would wait for ever.
      if (typeof name !== 'string' || !(name in local || name in server)) return undefined
      const own = combined[name as keyof OctoApi]
      if (own) return own
      const here = Reflect.get(local, name) as Operation | undefined
      if (name.startsWith('on')) {
        // What is told while the app runs comes from both, each with its own projects.
        return (listener: Listener) => {
          // What only the server tells has nobody to listen to on this computer.
          const stopHere = (here as ((heard: Listener) => () => void) | undefined)?.(listener)
          const there = Reflect.get(server, name) as (heard: Listener) => () => void
          const stopThere = there((projectId, ...rest) =>
            listener(`${SHARED}${projectId}`, ...rest),
          )
          return () => {
            stopHere?.()
            stopThere()
          }
        }
      }
      return (...given: unknown[]) => {
        const [first, ...rest] = given
        if (typeof first === 'string' && isSharedId(first)) {
          const there = Reflect.get(server, name) as Operation
          return there(first.slice(SHARED.length), ...rest)
        }
        return here?.(...given)
      }
    },
  })
}

const BAD_GATEWAY = 502
const EVENTS = /\/events$/

/**
 * `fetch` for the server through the main process of the desktop app: the same calls the web app
 * makes, without a token in the window. An address that answers a little at a time is followed
 * piece by piece.
 */
export function createBridgedFetch(bridge: ServerBridge): typeof fetch {
  const json = (body: unknown, status: number): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  return async (input, init) => {
    const path = String(input)
    if (EVENTS.test(path)) {
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          void bridge
            .stream(path, (text) => controller.enqueue(encoder.encode(text)))
            .finally(() => controller.close())
        },
      })
      return new Response(body, { status: 200 })
    }
    const sent = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    const answer = await bridge.call(init?.method ?? 'GET', path, sent)
    return answer.ok
      ? json(answer.value.body, answer.value.status)
      : json({ error: answer.code }, BAD_GATEWAY)
  }
}
