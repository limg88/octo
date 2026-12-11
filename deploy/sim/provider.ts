// A provider of the model for the simulation of an installation with no real one at hand: it
// lists two models, so that the controls pass and a model can be chosen, and answers a run out
// of what the searches of Octo found, quoting it word for word. No model is ever reached:
// nothing can be said of how good an answer is. A real provider is set in OCTO_LLM_BASE_URL.
import { startFakeProvider } from '../../packages/infrastructure/test/support/fake-provider.ts'

const PORT = 8080
const millis = (name: string): number | undefined =>
  process.env[name] ? Number(process.env[name]) : undefined

const delayMs = millis('OCTO_SIM_DELAY_MS')
const slowMs = millis('OCTO_SIM_SLOW_MS')
const provider = await startFakeProvider({
  listen: { host: '0.0.0.0', port: Number(process.env.OCTO_SIM_PROVIDER_PORT ?? PORT) },
  ...(delayMs === undefined ? {} : { delayMs }),
  ...(slowMs === undefined ? {} : { slowMs }),
})
console.log(`fake provider ready: ${provider.baseUrl}`)

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void provider.close().then(() => process.exit(0))
  })
}
