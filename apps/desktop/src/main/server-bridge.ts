import { DomainError } from '@octo/domain'

export type ServerBridgeDeps = {
  /** Where the server is; null: this computer was told of none. */
  address: () => Promise<string | null>
  /** The token of who is signed in; null when nobody is, or the organization gave no API. */
  token: () => Promise<string | null>
  fetch?: typeof fetch
}

/** Only the API of the server, by path: the window never names another host through here. */
const API_PATH = /^\/api\/[\x21-\x7e]*$/
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/**
 * The calls the window makes to the server, made here: the token of who is signed in never
 * reaches the window. Nothing is called when this computer knows no server or nobody is in.
 */
export function createServerBridge(deps: ServerBridgeDeps) {
  const send = deps.fetch ?? fetch

  async function request(method: string, path: string, body?: unknown): Promise<Response> {
    if (!API_PATH.test(path) || !METHODS.includes(method)) throw new DomainError('not_served')
    const origin = await deps.address()
    if (origin === null) throw new DomainError('not_served')
    const token = await deps.token()
    if (token === null) throw new DomainError('not_signed_in')
    return send(`${origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  return {
    origin: () => deps.address(),

    async call(method: string, path: string, body?: unknown) {
      const response = await request(method, path, body)
      return { status: response.status, body: (await response.json().catch(() => null)) as unknown }
    },

    /** Follows an address that answers a little at a time; each piece is told as it comes. */
    async stream(path: string, onChunk: (text: string) => void): Promise<null> {
      const response = await request('GET', path)
      if (!response.ok || response.body === null) throw new DomainError('not_served')
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return null
        onChunk(value)
      }
    },
  }
}

export type DesktopServerBridge = ReturnType<typeof createServerBridge>
