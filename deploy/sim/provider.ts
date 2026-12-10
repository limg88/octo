// A provider of the model for the simulation of an installation with no real one at hand: it
// lists two models, so that the controls pass and a model can be chosen, and answers nothing
// else. With it «Chiedi» does not answer: a real provider is set in OCTO_LLM_BASE_URL.
import { createServer } from 'node:http'

const PORT = 8080
const MODELS = ['sim/standard', 'sim/strong']
const NOT_HERE = 503

createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/v1/models') {
    const data = MODELS.map((id) => ({ id, object: 'model' }))
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ object: 'list', data }))
    return
  }
  response.writeHead(NOT_HERE, { 'content-type': 'application/json' })
  response.end(
    JSON.stringify({ error: { message: 'the provider of the simulation answers no run' } }),
  )
}).listen(PORT, '0.0.0.0', () => console.log(`fake provider ready on ${PORT}`))

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => process.exit(0))
