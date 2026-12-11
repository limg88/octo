// Demo 97: each person links Brainy and Galley with a sign-in of their own (OAuth 2.1 with
// PKCE and a registered client); the server keeps the link sealed; what a project reads is
// chosen from lists; Octo calls only the tools of its closed list.
// Usage: node demo/97-brainy-galley-accesso/demo.ts <work folder>
import {
  BRAINY_TOOLS,
  createLink,
  createMcpSession,
  GALLEY_TOOLS,
} from '../../packages/connectors/src/index.ts'
import { LUCIA, OLGA, ok, openStage, PAOLA, SHARED, say, step } from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { brainy, galley, linked } = stage

try {
  step('Nessuno è collegato')
  const before = await linked.view(SHARED, PAOLA.id)
  ok(
    before.services.every((service) => service.available && !service.mine),
    'Brainy e Galley sono collegabili, e Paola non è collegata a nessuno dei due',
  )

  step('Paola entra in Brainy dal browser')
  const address = new URL(await linked.begin('brainy', PAOLA))
  say(`indirizzo di accesso: ${address.origin}${address.pathname}?…`)
  ok(address.searchParams.get('code_challenge_method') === 'S256', 'il login usa PKCE (S256)')
  ok(address.searchParams.get('scope') === 'read write', 'a Brainy chiede lettura e scrittura')
  ok(
    address.searchParams.get('redirect_uri') === 'https://octo.example/links/brainy/callback',
    'il ritorno è un indirizzo fisso del server',
  )
  const sent = await brainy.approve(address.toString())
  const stray = await linked.finish('brainy', 'uno-stato-di-nessuno', sent.code).then(
    () => false,
    () => true,
  )
  ok(stray, 'un ritorno con uno stato che il server non ha dato è rifiutato')
  await linked.finish('brainy', sent.state, sent.code)
  ok((await linked.view(SHARED, PAOLA.id)).services[0]?.mine === true, 'Paola è collegata')

  step('Il collegamento è custodito cifrato')
  const [sealed = ''] = stage.kept()
  say(`ciò che il server tiene: ${sealed.slice(0, 48)}…`)
  ok(!/access_token|refresh_token/.test(sealed), 'nel testo custodito non si legge alcun token')

  step('Ognuno ha il proprio accesso; chi non lavora sul progetto non lo fa leggere')
  await stage.signIn('brainy', OLGA)
  await stage.signIn('galley', LUCIA)
  const view = await linked.view(SHARED, LUCIA.id)
  ok(view.services[0]?.mine === false, 'Lucia non è collegata a Brainy con l’accesso di Paola')
  ok(
    view.services[0]?.holders.join() === 'Paola Verdi',
    'Aurora si legge come Paola: Olga è entrata in Brainy ma non ha un ruolo nel progetto',
  )
  ok(
    galley.granted.every((scope) => scope === 'read'),
    'a Galley Octo chiede la sola lettura',
  )

  step('Che cosa legge il progetto si sceglie da elenchi')
  const [workspace] = await linked.choices(PAOLA, { kind: 'workspaces' })
  const archives = await linked.choices(PAOLA, {
    kind: 'archives',
    workspaceId: workspace?.id ?? '',
  })
  const options = await linked.choices(PAOLA, {
    kind: 'projects',
    collectionId: archives[0]?.id ?? '',
  })
  say(`workspace: ${workspace?.name} · archivio: ${archives.map(({ name }) => name).join(', ')}`)
  say(`opzioni di «Project»: ${options.map(({ name }) => name).join(', ')}`)
  ok(
    options.some(({ name }) => name === 'Aurora'),
    'l’opzione del progetto viene da Brainy',
  )
  const typed = await linked
    .saveBrainy(SHARED, PAOLA, {
      workspaceId: 'un-id-scritto-a-mano',
      spaceId: 'x',
      collectionId: 'y',
      archiveCollectionId: null,
      project: 'Aurora',
      since: null,
    })
    .then(
      () => false,
      () => true,
    )
  ok(typed, 'un id che non è un id è rifiutato, e nulla viene salvato')
  const others = await linked
    .saveBrainy(SHARED, PAOLA, {
      workspaceId: workspace?.id ?? '',
      spaceId: workspace?.id ?? '',
      collectionId: archives[0]?.id ?? '',
      archiveCollectionId: null,
      project: 'Colloqui',
      since: null,
    })
    .then(
      () => false,
      () => true,
    )
  ok(others, 'l’archivio privato non si può indicare come collection da leggere')

  step('Octo chiama solo gli strumenti del suo elenco chiuso')
  say(`Brainy: ${BRAINY_TOOLS.join(', ')}`)
  say(`Galley: ${GALLEY_TOOLS.join(', ')}`)
  const state = {}
  let kept = state
  const link = createLink({
    serverUrl: brainy.url,
    redirectUrl: 'https://octo.example/back',
    scope: 'read write',
    store: {
      load: async () => kept,
      save: async (next) => {
        kept = next
      },
    },
  })
  const again = await brainy.approve(await link.begin())
  await link.finish(again.code, again.state)
  const session = createMcpSession({ url: brainy.url, tools: BRAINY_TOOLS, link })
  const calls = brainy.calls.length
  const refused = await session.call('trash_page', { page_id: 'x' }).then(
    () => false,
    (error: { code?: string }) => error.code === 'call_blocked',
  )
  await session.close()
  ok(refused, '«trash_page» non è nell’elenco: la chiamata è fermata')
  ok(brainy.calls.length === calls, 'e a Brainy non è arrivato nulla')

  step('Paola toglie il suo accesso')
  await linked.forget('brainy', PAOLA.id)
  ok(
    (await linked.view(SHARED, PAOLA.id)).services[0]?.mine === false,
    'il collegamento non c’è più',
  )
  console.log('\nDemo 97 riuscita.')
} finally {
  await stage.close()
}
