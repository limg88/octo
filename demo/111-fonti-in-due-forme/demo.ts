// Demo 111: a citation in two forms. On the desktop a file and a sentence, checked on the file;
// on the server a document and its page or minute, checked on what the tools of the run gave
// back, and nowhere else. No model, no database, no service.
// Usage: node demo/111-fonti-in-due-forme/demo.ts
import {
  checkAnswer,
  citedSource,
  type DraftAnswer,
  type ReadPassage,
} from '../../packages/domain/src/index.ts'
import { ok, say, step } from '../lib/steps.ts'

const register: ReadPassage[] = [
  {
    document: 'gal-contratto-aurora',
    name: 'Contratto Aurora',
    pages: { from: 4, to: 4 },
    seconds: null,
    text: 'Art. 9 — La penale per ritardo è dello 0,5% per ogni settimana.',
    origin: { name: 'Galley', url: 'https://galley.example/d/gal-contratto-aurora?p=4' },
  },
  {
    document: 'bry-kickoff',
    name: 'Kickoff Aurora',
    pages: null,
    seconds: { from: 300, to: 420 },
    text: 'Marco: il collaudo parte il 12 gennaio, lo confermo per iscritto.',
    origin: { name: 'Brainy', url: 'https://brainy.example/p/kickoff' },
  },
]

const draft: DraftAnswer = {
  text: 'La penale è dello 0,5% a settimana [1]; il collaudo parte il 12 gennaio [2]. Il budget è di 90.000 euro [3], lo dice il listino [4].',
  citations: [
    {
      kind: 'document',
      n: 1,
      document: 'gal-contratto-aurora',
      page: 4,
      quote: 'penale per ritardo è dello 0,5%',
    },
    {
      kind: 'document',
      n: 2,
      document: 'bry-kickoff',
      minute: '6:10',
      quote: 'il collaudo parte il 12 gennaio',
    },
    {
      kind: 'document',
      n: 3,
      document: 'gal-offerta',
      page: 2,
      quote: 'budget complessivo di 90.000 euro',
    },
    {
      kind: 'document',
      n: 4,
      document: 'gal-contratto-aurora',
      page: 7,
      quote: 'listino prezzi in allegato',
    },
  ],
  missing: [],
}

step('Il registro della corsa: ciò che gli strumenti hanno restituito')
for (const passage of register) say(`${passage.name} (${passage.document}): «${passage.text}»`)

step('Le citazioni del modello, controllate sul registro')
const checked = checkAnswer(draft, new Map(), [], register)
for (const citation of checked.citations) {
  say(
    `[${citation.n}] ${citedSource(citation)} → ${citation.status}${citation.origin ? `, si apre in ${citation.origin.name}` : ''}`,
  )
}
const status = checked.citations.map((citation) => citation.status)
ok(status[0] === 'verified', 'la pagina 4 del contratto è stata letta e contiene la frase')
ok(status[1] === 'verified', 'il minuto 6:10 del kickoff è stato letto e contiene la frase')
ok(
  status[2] === 'document_not_read',
  'un documento che nessuno strumento ha dato non si può citare',
)
ok(
  status[3] === 'passage_not_read',
  'una pagina non letta non si può citare, anche se il documento sì',
)
ok(
  checked.citations[0]?.origin?.name === 'Galley',
  'la citazione riscontrata porta l’indirizzo da aprire',
)

step('Sul desktop, la citazione di sempre')
const desktop = checkAnswer(
  {
    text: 'Consegna il 12 dicembre [1].',
    citations: [{ n: 1, path: 'wiki/stato.md', quote: 'consegna è il 12 dicembre' }],
    missing: [],
  },
  new Map([
    [
      'wiki/stato.md',
      { kind: 'found', text: 'La consegna è il 12 dicembre.', modifiedAt: '2026-12-01T09:00:00Z' },
    ],
  ]),
)
say(
  `[1] ${desktop.citations[0] ? citedSource(desktop.citations[0]) : ''} → ${desktop.citations[0]?.status}`,
)
ok(
  desktop.citations[0]?.status === 'verified',
  'percorso più frase, senza tipo, si controlla sul file come prima',
)
console.log('\nDemo 111 riuscita.')
