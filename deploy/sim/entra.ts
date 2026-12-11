// The sign-in of an organization for the simulation of an installation (deploy/compose.sim.yml):
// it stands where Microsoft Entra ID is on a real server, with one synthetic person, or with
// those of OCTO_SIM_OTHERS beside it («id|name|address», one per line or separated by «;»), and
// asks for no password: its page lets who is in front of it choose who signs in. Never part of a real installation: the image of the server does not have it.
import { startFakeEntra } from '../../packages/infrastructure/test/support/fake-entra.ts'

const asked = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`set ${name}`)
  return value
}

/** The other people of the simulation, as the environment lists them. */
const others = (process.env.OCTO_SIM_OTHERS ?? '')
  .split(/[;\n]/)
  .map((line) => line.split('|').map((part) => part.trim()))
  .filter((parts) => parts.length === 3 && parts.every((part) => part !== ''))
  .map(([id = '', name = '', email = '']) => ({ id, name, email }))

const origin = asked('OCTO_SIM_ENTRA_ORIGIN')
const entra = await startFakeEntra({
  tenantId: asked('OCTO_ENTRA_TENANT_ID'),
  clientId: asked('OCTO_WEB_CLIENT_ID'),
  person: {
    id: asked('OCTO_SIM_PERSON_ID'),
    name: asked('OCTO_SIM_PERSON_NAME'),
    email: asked('OCTO_SIM_PERSON_EMAIL'),
  },
  others,
  api: { audience: asked('OCTO_API_AUDIENCE'), scope: asked('OCTO_WEB_API_SCOPE') },
  webRedirects: [`${asked('OCTO_SIM_WEB_ORIGIN')}/`],
  interactive: true,
  listen: { host: '0.0.0.0', port: Number(new URL(origin).port), origin },
})
console.log(`fake sign-in ready: ${entra.authority}`)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void entra.close().then(() => process.exit(0))
  })
}
