// Stands in for the Claude Code executable in tests. The question, read from standard input,
// chooses the behaviour; the events have the shape of `claude -p --output-format stream-json`.
import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)

if (args.includes('--version')) {
  console.log('9.9.9 (Fake Claude)')
  process.exit(0)
}

const emit = (event) => console.log(JSON.stringify(event))
const toolUse = (name, input) =>
  emit({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })

let question = ''
for await (const chunk of process.stdin) question += chunk

const answer = {
  text: 'La consegna è il 12 dicembre [1].',
  citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
  missing: [],
}

// As the real one: the model asked with --model, or the default of the seat.
const asked = args.indexOf('--model')
emit({
  type: 'system',
  subtype: 'init',
  model: asked < 0 ? 'claude-fake-default' : `claude-${args[asked + 1]}-fake`,
})

const WORDS_QUOTED = 60

/** What the author of a mail of the memory wrote: the first line after its header and title. */
function firstLineOf(path, most = WORDS_QUOTED) {
  try {
    const lines = readFileSync(join(process.cwd(), path), 'utf8').split('\n')
    const body = lines.slice(lines.indexOf('---', 1) + 1)
    const line = body.find((candidate) => candidate.trim() !== '' && !candidate.startsWith('#'))
    return (line ?? '').trim().slice(0, most).trim()
  } catch {
    return ''
  }
}

/**
 * Whom the first line of a mail asks: the whole group, another person named before a comma, or
 * the Project Manager when it names them or writes to them alone. A mail to many that names
 * nobody is in doubt, and in doubt it is not the Project Manager's.
 */
function addresseeOf(line, pmName, to) {
  if (/\b(a tutti|tutti|all|team)\b/i.test(line))
    return { addressee: 'everyone', addresseeName: null }
  const named = /^(?:ciao |buongiorno |gentile )?([A-ZÀ-Ý][a-zà-ÿ]+),/.exec(line)?.[1]
  const own = (pmName ?? '').split(/\s+/).some((part) => part !== '' && part === named)
  if (named && !own) return { addressee: 'someone_else', addresseeName: named }
  const alone = (to.match(/@/g) ?? []).length <= 1
  return { addressee: own || alone ? 'me' : 'everyone', addresseeName: null }
}

/** An answer that gives what was asked, as far as a fake can tell: not one that only promises. */
const GIVES = /\b(in allegato|ecco|fatto|risolto)\b/i

/** The answer of a colleague that gives what a conversation asked: the latest one that does. */
function resolvedBy(thread) {
  const answer = [...thread]
    .reverse()
    .find((mail) => mail.team && GIVES.test(firstLineOf(mail.path)))
  return answer ? { id: answer.id, quote: firstLineOf(answer.path) } : null
}

const MONTHS = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
]
const ASKED_BY = new RegExp(`entro (?:[a-zì]+ )?(\\d{1,2}) (${MONTHS.join('|')})`, 'i')

/** A mail that only thanks, confirms or informs asks nothing of who reads it. */
const ASKS_NOTHING = /\b(grazie|per conoscenza|vi informo|confermo che|ricevuto)\b/i

// A run that proposes the glossary: one pair, unless the PM already has it.
if (args.join(' ').includes('You look for the words the transcripts of a project heard badly')) {
  const { known } = JSON.parse(question)
  const pair = { heard: 'aurora uan', right: 'Aurora ONE' }
  emit({
    type: 'result',
    is_error: false,
    structured_output: { pairs: known.some((kept) => kept.heard === pair.heard) ? [] : [pair] },
  })
  process.exit(0)
}

// A run that says whose the meetings in doubt are: a title that names another project is of
// something else, and the rest cannot be told.
if (args.join(' ').includes('You say whether some meetings are of one project')) {
  const { meetings } = JSON.parse(question)
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      meetings: meetings.map((meeting) =>
        /zefiro|boreale/i.test(meeting.title)
          ? { id: meeting.id, place: 'other', reason: 'Il titolo nomina un altro progetto.' }
          : {
              id: meeting.id,
              place: 'unknown',
              reason: 'Il titolo non nomina il progetto e nessun partecipante è del progetto.',
            },
      ),
    },
  })
  process.exit(0)
}

// A run of the judge of the mail: every mail given is weighed, with words copied from its file.
if (args.join(' ').includes('You read the mail a Project Manager is written to')) {
  const { mails, pm } = JSON.parse(question)
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      mails: mails.map((mail) => {
        const money = /budget|ordine|fattur/i.test(mail.subject)
        const quote = firstLineOf(mail.path)
        const asksAction = !ASKS_NOTHING.test(quote)
        const whom = addresseeOf(quote, pm?.name ?? null, mail.to ?? '')
        return {
          id: mail.id,
          importance: !asksAction ? 'bassa' : money ? 'alta' : 'media',
          reason: !asksAction
            ? 'Ringrazia o informa: non chiede nulla.'
            : money
              ? 'Riguarda il budget del progetto: va confermato al cliente.'
              : whom.addressee === 'me'
                ? 'Chiede una risposta, ma nulla si ferma nel frattempo.'
                : 'Non è chiaro che chieda qualcosa a te: nel dubbio non è tua.',
          quote,
          deadline: null,
          ...whom,
          asksAction,
          resolvedBy: resolvedBy(mail.thread ?? []),
        }
      }),
    },
  })
  process.exit(0)
}

// A run on the mail of the PM that waits: the day asked by is the one the first line names.
if (args.join(' ').includes('You say, of each, the day it asks an answer by')) {
  const { mails } = JSON.parse(question)
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      mails: mails.map((mail) => {
        const found = ASKED_BY.exec(firstLineOf(mail.path, Number.POSITIVE_INFINITY))
        if (!found) return { id: mail.id, replyBy: null, quote: '' }
        const month = String(MONTHS.indexOf(found[2].toLowerCase()) + 1).padStart(2, '0')
        return {
          id: mail.id,
          replyBy: `${mail.date.slice(0, 4)}-${month}-${found[1].padStart(2, '0')}`,
          quote: found[0],
        }
      }),
    },
  })
  process.exit(0)
}

// A run on the mail of the colleagues: a mail that gives something closes the open point whose
// title it names by its first word.
if (args.join(' ').includes('keeps a register of the open points')) {
  const { points, mails } = JSON.parse(question)
  const verdicts = []
  for (const point of points) {
    const word = point.title.split(/\s+/)[0].toLowerCase()
    const mail = mails.find((candidate) => {
      const line = firstLineOf(candidate.path)
      return GIVES.test(line) && line.toLowerCase().includes(word)
    })
    if (mail) {
      verdicts.push({
        id: point.id,
        outcome: 'resolved',
        said: `Chiuso da una mail di ${mail.from.replace(/\s*<.*$/, '')}.`,
        path: mail.path,
        quote: firstLineOf(mail.path),
      })
    }
  }
  emit({ type: 'result', is_error: false, structured_output: { verdicts } })
  process.exit(0)
}

// A run of the judge of what comes first: a sentence for each signal, with words of a file. A
// mail is backed by its own first line, anything else by the state of the project when there.
if (args.join(' ').includes('A Project Manager opens the page of the day of one project')) {
  const { items } = JSON.parse(question)
  const WHY = {
    meeting_soon:
      'Alla riunione si decide la data del collaudo: conviene arrivarci con lo stato aggiornato.',
    due: 'La consegna è vicina: chiudere oggi evita di portarsi dietro numeri non allineati.',
    later: 'L’avevi rimandata a oggi e la consegna si avvicina.',
    important_mail: 'Il cliente aspetta una conferma sul budget del progetto.',
    worse: 'È peggiorata e la consegna si avvicina.',
  }
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      sentences: items.map((item) => {
        const mail = item.facts.kind === 'mail_reply' ? item.facts.path : null
        return {
          key: item.key,
          text: WHY[item.rule],
          path: mail ?? 'wiki/stato.md',
          quote: mail ? firstLineOf(mail) : 'fissata al 12 dicembre 2026',
        }
      }),
    },
  })
  process.exit(0)
}

// A run of the comment on the dashboard: sentences made only of the numbers given, one that
// names the bug stuck longest, and one with a number of its own that the code must throw away.
if (args.join(' ').includes('reads the dashboard of the bugs and of the sprint')) {
  const { figures } = JSON.parse(question)
  const { now, atPeriodStart, stuckLongest } = figures.bugs
  const worst = stuckLongest[0]
  const sentences = [
    {
      text: atPeriodStart
        ? `I bug aperti sono ${now.open}, erano ${atPeriodStart.open} all'inizio del periodo.`
        : `I bug aperti sono ${now.open}.`,
      ids: [],
    },
  ]
  if (worst) {
    sentences.push({
      text: `Il bug #${worst.id} è fermo da ${worst.daysInState} giorni: è il primo da guardare.`,
      ids: [worst.id],
    })
  }
  sentences.push({ text: 'La chiusura migliora del 73 per cento.', ids: [] })
  emit({ type: 'result', is_error: false, structured_output: { sentences } })
  process.exit(0)
}

// A run of the reminder for an item that waits: a few lines that quote the question.
if (args.join(' ').includes('wants to chase an answer on one item of the tracker')) {
  const { item, from } = JSON.parse(question)
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      to: item.assignee,
      text: [
        `Buongiorno${item.assignee ? ` ${item.assignee}` : ''},`,
        `torno sulla voce #${item.id} «${item.title}». Il ${item.askedAt.slice(0, 10)} ${item.askedBy} chiedeva: «${item.question}»`,
        `Sono passati ${item.workdays} giorni lavorativi e ci serve una risposta per andare avanti.`,
        ...(from ? [`Grazie, ${from}`] : ['Grazie']),
      ].join('\n'),
    },
  })
  process.exit(0)
}

// A run of who prepares the meetings of the day: for each meeting a question from the last
// recording (its first line that is not a title), and one from the first mail that waits.
if (args.join(' ').includes('A Project Manager prepares the meetings of the day')) {
  const { meetings } = JSON.parse(question)
  const firstWords = (path) => {
    try {
      const lines = readFileSync(join(process.cwd(), path), 'utf8').split('\n')
      const body = lines[0] === '---' ? lines.slice(lines.indexOf('---', 1) + 1) : lines
      const line = body.find((candidate) => candidate.trim() !== '' && !candidate.startsWith('#'))
      return (line ?? '').trim()
    } catch {
      return ''
    }
  }
  const notes = []
  for (const meeting of meetings) {
    const last = meeting.lastFiles[0]
    if (last && firstWords(last) !== '') {
      notes.push({
        key: meeting.key,
        text: 'Chiedi a che punto è ciò che era rimasto aperto l’ultima volta.',
        path: last,
        quote: firstWords(last),
      })
    }
    const mail = meeting.mails[0]
    if (mail && firstWords(mail) !== '') {
      notes.push({
        key: meeting.key,
        text: 'Preparati a rispondere alla mail che aspetta: te lo chiederanno.',
        path: mail,
        quote: firstWords(mail),
      })
    }
    if (meeting.subject.includes('senza fonte')) {
      notes.push({
        key: meeting.key,
        text: 'Porta una cosa che nessun file dice.',
        path: last ?? 'nessun-file.md',
        quote: 'queste parole non stanno in nessun file',
      })
    }
  }
  emit({ type: 'result', is_error: false, structured_output: { notes } })
  process.exit(0)
}

// A run of the reader of the meetings of a day. A line of a file that names an open point closes
// it when it says so («fatto», «chiuso», «risolto», «consegnato»), otherwise it is what was said
// of it; a line that starts with «Azione:» opens a point, with who takes it in brackets and the
// day after «entro». A point whose title holds «senza fonte» is closed on words no file has.
if (args.join(' ').includes('A Project Manager closes the day of one project')) {
  const { points, meetings } = JSON.parse(question)
  const CLOSES = /\b(fatto|fatta|chiuso|chiusa|risolto|risolta|consegnato|consegnata)\b/i
  const ACTION = /^[-*\s]*Azione:\s*(.+)$/i
  const verdicts = []
  const opened = []
  for (const meeting of meetings) {
    for (const path of meeting.files) {
      let lines = []
      try {
        lines = readFileSync(join(process.cwd(), path), 'utf8').split('\n')
      } catch {
        continue
      }
      for (const raw of lines) {
        const line = raw.trim()
        const action = ACTION.exec(line)
        if (action) {
          const words = action[1]
          opened.push({
            title: words
              .replace(/\s*\([^)]*\)/, '')
              .replace(/\s*entro \d{4}-\d{2}-\d{2}/, '')
              .replace(/\.$/, '')
              .trim(),
            owner: /\(([^)]*)\)/.exec(words)?.[1] ?? '',
            due: /entro (\d{4}-\d{2}-\d{2})/.exec(words)?.[1] ?? null,
            path,
            quote: line,
          })
          continue
        }
        for (const point of points) {
          if (verdicts.some((verdict) => verdict.id === point.id)) continue
          if (!line.toLowerCase().includes(point.title.toLowerCase())) continue
          verdicts.push({
            id: point.id,
            outcome: CLOSES.test(line) ? 'resolved' : 'open',
            said: line.replace(/^[-*\s]+/, ''),
            path,
            quote: line,
          })
        }
      }
    }
  }
  const first = meetings[0]?.files[0] ?? 'nessun-file.md'
  for (const point of points) {
    if (!point.title.includes('senza fonte')) continue
    verdicts.push({
      id: point.id,
      outcome: 'resolved',
      said: 'Se n’è parlato come di cosa fatta.',
      path: first,
      quote: 'queste parole non stanno in nessun file',
    })
  }
  emit({ type: 'result', is_error: false, structured_output: { verdicts, points: opened } })
  process.exit(0)
}

// A run of the judge of the risks: one risk, with its source in the project.
if (args.join(' ').includes('You look for the risks of one project')) {
  const { alreadyInTheRegister } = JSON.parse(question)
  const title = 'La consegna del modulo ordini è a ridosso del collaudo'
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      risks: alreadyInTheRegister.includes(title)
        ? []
        : [
            {
              title,
              why: 'Fra la consegna e il collaudo restano pochi giorni: un ritardo sulla consegna sposta il collaudo.',
              path: 'wiki/stato.md',
              quote: 'fissata al 12 dicembre 2026',
            },
          ],
    },
  })
  process.exit(0)
}

// A run that corrects how a kind is written: the instructions as they are come in the system
// prompt, the request of the PM on standard input. What is asked is added as a rule.
if (args.join(' ').includes('You maintain the instructions a writer follows')) {
  const prompt = args.join(' ')
  const now = prompt.slice(
    prompt.indexOf('<kind_instructions>') + '<kind_instructions>'.length,
    prompt.indexOf('</kind_instructions>'),
  )
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      instructions: `${now.trim()}\n\nRegola del PM: ${question.trim()}`,
      summary: 'Ho aggiunto in fondo la regola chiesta; il resto è com’era.',
    },
  })
  process.exit(0)
}

// A run of the red team: it is told so in its system prompt, and reads the text on standard input.
if (args.join(' ').includes('You attack the content of a deliverable')) {
  const invented = question.includes('99.000')
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      verdict: invented ? 'fix_first' : 'deliverable',
      findings: invented
        ? [
            {
              severity: 'grave',
              finding: 'Il budget non ha una fonte',
              where: 'budget residuo è di 99.000 euro',
              why: 'Il cliente può chiedere da dove viene',
            },
          ]
        : [],
      holds: 'La data di consegna è sostenuta dalla fonte.',
    },
  })
  process.exit(0)
}

// A run of a writer given the outline of a model deck: the same slides, for the period asked.
const outlined = /<deck_outline>\n([\s\S]*?)\n<\/deck_outline>/.exec(args.join(' '))
if (outlined) {
  const outline = JSON.parse(outlined[1])
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      deck: {
        slides: outline.slides.map((slide) => ({
          slide: slide.slide,
          // The model's last slide of content has nothing for this period.
          skip: slide.texts.some((text) => text.text.startsWith('Rischi')),
          texts: slide.texts.map((text) => ({
            id: text.id,
            text: text.text.replace('del periodo scorso', 'dello Sprint 28').replace('PI6', 'PI7'),
          })),
          tables: slide.tables.map((table) => ({
            id: table.id,
            columns: table.columns,
            rows: [
              ['Modulo ordini: consegna fissata al 12 dicembre 2026 [1]', 'In corso'].slice(
                0,
                table.columns.length,
              ),
            ],
          })),
        })),
      },
      citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
      missing: ['Rischi del periodo: nessuna fonte li elenca.'],
    },
  })
  process.exit(0)
}

// A run of a writer given the Word template of the kind: its sections, in its order.
const sectioned = /<template_sections>\n([\s\S]*?)\n<\/template_sections>/.exec(args.join(' '))
if (sectioned) {
  const headings = sectioned[1].split('\n')
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      text: headings
        .map((heading, at) =>
          at === 0
            ? `${heading}\n\nLa consegna del modulo ordini è fissata al 12 dicembre 2026 [1].`
            : `${heading}\n\nNessuna fonte del progetto lo dice.`,
        )
        .join('\n\n'),
      citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
      missing: headings.slice(1).map((heading) => heading.replace(/^#+\s*/, '')),
    },
  })
  process.exit(0)
}

// A question that continues a conversation: the answer says what it takes up.
const earlier =
  /<earlier_in_this_conversation>[\s\S]*?Question: ([^\n]*)[\s\S]*<\/earlier_in_this_conversation>/.exec(
    question,
  )
if (earlier && !question.includes('#')) {
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      text: `Riprendo dalla domanda «${earlier[1]}»: la consegna resta fissata al 12 dicembre 2026 [1].`,
      citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
      missing: [],
    },
  })
  process.exit(0)
}

// A run of the writer of a status report: sections with headings, some lines and tables.
if (args.join(' ').includes('Write the status report of the period')) {
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      text: [
        '# Stato di avanzamento — Aurora',
        '## Periodo e sintesi',
        'Il periodo si chiude **in linea** con il piano: la consegna del modulo ordini resta fissata al 12 dicembre 2026 [1].',
        '## Avanzamento per obiettivo',
        '| Obiettivo | Stato | Prossima scadenza |\n|---|---|---|\n| Modulo ordini | In corso | 12 dicembre 2026 |\n| Integrazione magazzino | Da avviare | Da pianificare |',
        '## Prossimi passi',
        '- Collaudo del modulo ordini con il cliente\n- Pianificazione dell’integrazione con il magazzino',
        '## Rischi e blocchi',
        '| Rischio | Responsabile |\n|---|---|\n| Ambiente di prova non ancora disponibile | Cliente |',
        '## Decisioni richieste',
        '1. Conferma della data di collaudo, entro il 20 novembre 2026',
      ].join('\n\n'),
      citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
      missing: [],
    },
  })
  process.exit(0)
}

// A run of the writer of a page of the memory of the project: dated facts, each with its source.
if (args.join(' ').includes('Write or update one page of the curated memory')) {
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      text: [
        '## Dove siamo',
        '- La consegna del modulo ordini è fissata al 12 dicembre 2026 (al 2026-11-17) [1].',
        '## Numeri correnti',
        '- Il budget residuo è di 14.500 euro (al 2026-11-17) [2].',
      ].join('\n\n'),
      citations: [
        { n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' },
        { n: 2, path: 'wiki/stato.md', quote: 'Il budget residuo è di 14.500 euro' },
      ],
      missing: ['Che cosa è in attesa dal cliente'],
    },
  })
  process.exit(0)
}

// A run of the writer of release notes: what changes for who uses the system.
if (args.join(' ').includes('Write the release notes')) {
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      text: [
        '## Rilascio',
        'Il rilascio porta il modulo ordini, la cui consegna è fissata al 12 dicembre 2026 [1].',
        '## Novità',
        '- Gestione degli ordini dal nuovo modulo',
        '## Problemi noti',
        '- Nessuno segnalato nelle fonti del progetto',
      ].join('\n\n'),
      citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
      missing: ['Elenco delle voci chiuse per questo rilascio'],
    },
  })
  process.exit(0)
}

// A run of the writer of an estimate: it gives the lines, never the totals.
if (args.join(' ').includes('Write an estimate of effort in days')) {
  emit({
    type: 'result',
    is_error: false,
    structured_output: {
      text: '## Perimetro\n\nMigrazione del modulo ordini [1].\n\n## Stima\n\n{{STIMA}}\n\n## Domande aperte\n\n- Chi fa il collaudo?',
      citations: [{ n: 1, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' }],
      missing: ['Numero di requisiti da migrare'],
      wbs: [
        {
          id: 'W-01',
          fase: 'Analisi',
          attivita: 'Allineamento con il cliente',
          driver: 'Una riunione [1]',
          ruolo: 'PM',
          ott: 1,
          prob: 2,
          pess: 3,
          stato: 'parziale',
        },
        {
          id: 'W-02',
          fase: 'Sviluppo',
          attivita: 'Migrazione',
          driver: 'Modulo ordini [1]',
          ruolo: 'Dev',
          ott: 4,
          prob: 6,
          pess: 14,
          stato: 'mancante',
        },
        {
          id: 'W-03',
          fase: 'Sviluppo',
          attivita: 'Riga sbagliata',
          driver: 'Niente',
          ruolo: 'Dev',
          ott: 5,
          prob: 3,
          pess: 9,
          stato: 'completo',
        },
      ],
    },
  })
  process.exit(0)
}

const MEETINGS_FOLDER = '_octo/riunioni'

/**
 * The first passage of a meeting of the memory, from its transcript when the run was given one
 * and from its report otherwise: the one whose folder the
 * request names or, for a question marked `#riunione`, the first the project holds.
 */
function meetingPassage(request) {
  try {
    const named = /_octo\/riunioni\/([^\s"/]+)/.exec(request)?.[1]
    const folder =
      named ??
      (request.includes('#riunione')
        ? readdirSync(join(process.cwd(), MEETINGS_FOLDER)).find((name) => !name.startsWith('_'))
        : undefined)
    if (!folder) return null
    const transcript = `${MEETINGS_FOLDER}/${folder}/transcript.md`
    // The transcript is there only when Octo fetched it for this run: otherwise the report.
    if (existsSync(join(process.cwd(), transcript))) {
      const said = /\*\*(?:: | · [\d:]+\n)(.+)/.exec(
        readFileSync(join(process.cwd(), transcript), 'utf8'),
      )?.[1]
      return said ? { path: transcript, quote: said.trim() } : null
    }
    const path = `${MEETINGS_FOLDER}/${folder}/report.md`
    const line = readFileSync(join(process.cwd(), path), 'utf8')
      .split('\n')
      .map((text) => text.replace(/^[-*] /, '').trim())
      .find((text) => text !== '' && !text.startsWith('#'))
    return line ? { path, quote: line } : null
  } catch {
    return null
  }
}

console.log('not json at all')

// A run with calculations: the fence is in the arguments. The fake writes in the work folder as
// a script of the real one would, and answers with a table computed from a file of the project.
const workAt = args.indexOf('--add-dir')
if (workAt >= 0 && args.includes('Bash')) {
  const work = args[workAt + 1]
  const settings = JSON.parse(args[args.indexOf('--settings') + 1])
  const prompt = args.join(' ')
  // The script of a deliverable: run for real, with the interpreter the fence allows.
  if (
    prompt.includes('You run the script of a deliverable') ||
    prompt.includes('You maintain the script of a deliverable')
  ) {
    const python = /^Bash\("(.+)" \*\)$/.exec(
      args.find((arg) => arg.startsWith('Bash(')) ?? '',
    )?.[1]
    const correcting = prompt.includes('You maintain the script')
    if (correcting) {
      // A correction in words, as far as a fake goes: `chiave=valore` changes the configuration.
      const config = JSON.parse(readFileSync(join(work, 'config.json'), 'utf8'))
      for (const [, key, value] of question.matchAll(/([a-zA-Z]+)=([^;\n]+)/g))
        config[key] = value.trim()
      writeFileSync(join(work, 'config.json'), JSON.stringify(config, null, 1))
      appendFileSync(join(work, 'istruzioni.md'), `\nCorrezione del PM: ${question.trim()}\n`)
    }
    toolUse('Bash', { command: `${python} ${work}/script.py` })
    const ran = spawnSync(python, [join(work, 'script.py')], { encoding: 'utf8' })
    const said = `${ran.stdout ?? ''}${ran.stderr ?? ''}`.trim()
    emit({
      type: 'result',
      is_error: false,
      result: 'ok',
      structured_output: correcting
        ? { summary: `Ho aggiornato la configurazione come chiesto. Lo script ora dice: ${said}` }
        : { said },
    })
    process.exit(0)
  }
  if (question.includes('#sandbox')) {
    emit({
      type: 'result',
      is_error: true,
      result: 'Error: sandbox is not available on this system',
    })
    process.exit(1)
  }
  const lines = readFileSync(join(process.cwd(), 'wiki', 'stato.md'), 'utf8').split('\n')
  mkdirSync(join(work, 'dettaglio'), { recursive: true })
  writeFileSync(join(work, 'righe.csv'), `righe\n${lines.length}\n`)
  writeFileSync(join(work, 'dettaglio', 'calcolo.py'), 'print("righe")\n')
  toolUse('Bash', { command: 'python3 calcolo.py' })
  emit({
    type: 'result',
    is_error: false,
    result: 'ok',
    structured_output: {
      text: 'Ho contato le righe del file di stato.',
      citations: [],
      // A test asks what the fence was: said only then, never in a demo.
      missing: question.includes('#recinto')
        ? [
            `fence:${settings.sandbox.enabled && settings.sandbox.failIfUnavailable && !settings.sandbox.allowUnsandboxedCommands}`,
            `prompts:${args[args.indexOf('--permission-prompts') + 1]}`,
          ]
        : [],
      tables: [
        {
          title: 'Righe del file di stato',
          columns: ['file', 'righe'],
          rows: [['wiki/stato.md', String(lines.length)]],
          sources: question.includes('#senzafonte') ? ['wiki/non-esiste.md'] : ['wiki/stato.md'],
          file: question.includes('#senzafile') ? 'mai-scritto.csv' : 'righe.csv',
        },
      ],
    },
  })
  process.exit(0)
}

// A long request that ends: the answer comes after a while, as with the real one.
const WAIT_MS = 8000
if (question.includes('#attesa')) await new Promise((resolve) => setTimeout(resolve, WAIT_MS))

if (question.includes('#lento')) {
  await new Promise((resolve) => setTimeout(resolve, 60_000))
} else if (question.includes('#accesso')) {
  emit({ type: 'result', is_error: true, result: 'Invalid API key · Please run /login' })
  process.exit(1)
} else if (question.includes('#limite')) {
  emit({ type: 'result', is_error: true, result: 'Claude usage limit reached. Resets at 3pm.' })
  process.exit(1)
} else if (question.includes('#rotto')) {
  console.error('boom')
  process.exit(2)
} else if (question.includes('#forma')) {
  emit({ type: 'result', is_error: false, structured_output: { text: 42 } })
} else {
  // A question of context, once the project has a page of memory: answered from the page.
  const memoryPage = '_octo/progetto/memoria/fatti-correnti.md'
  if (/a che punto siamo/i.test(question) && existsSync(join(process.cwd(), memoryPage))) {
    answer.text =
      'La consegna del modulo ordini è fissata al 12 dicembre 2026, secondo la memoria del progetto [1] e la sua fonte [2].'
    answer.citations = [
      {
        n: 1,
        path: memoryPage,
        quote: 'La consegna del modulo ordini è fissata al 12 dicembre 2026',
      },
      { n: 2, path: 'wiki/stato.md', quote: 'fissata al 12 dicembre 2026' },
    ]
  }
  const passage = meetingPassage(question)
  if (passage) {
    answer.text = `In riunione è stato detto: «${passage.quote}» [1].`
    answer.citations = [{ n: 1, ...passage }]
  }
  toolUse('Grep', { pattern: 'consegna' })
  toolUse('Glob', { pattern: '**/*.md' })
  toolUse('Read', { file_path: join(process.cwd(), 'wiki', 'stato.md') })
  toolUse('Bash', { command: 'ignored' })
  toolUse('StructuredOutput', answer)
  // A writer told how to address a person follows the text of the project on its people: the
  // PM's word on the recipient when there is one, else the formal form.
  if (args.join(' ').includes('choose how to\naddress them')) {
    let people = ''
    try {
      people = readFileSync(
        join(process.cwd(), '_octo', 'progetto', 'persone-e-calendario.md'),
        'utf8',
      )
    } catch {
      // No text on the people: nobody fixed how they are addressed.
    }
    answer.text = `${people.includes('dà del tu') ? 'Ciao Carla,' : 'Gentile dottoressa Bianchi,'}\n\n${answer.text}`
  }
  // The passage of a finding written again alone: what the reading contested is gone.
  if (question.includes('#inventa') && !question.includes('Riscrivi solo questo passo')) {
    answer.text += ' Il budget residuo è di 99.000 euro [2].'
    answer.citations.push({ n: 2, path: 'wiki/stato.md', quote: 'budget residuo di 99.000 euro' })
  }
  if (question.includes('#sportello')) {
    // What the run was given as its connectors: where, readable by whom, and whether the
    // credential is among the arguments.
    const file = args[args.indexOf('--mcp-config') + 1]
    const config = readFileSync(file, 'utf8')
    const { headers } = JSON.parse(config).mcpServers.octo
    const credential = headers.Authorization.replace('Bearer ', '')
    answer.missing = [
      `file:${file}`,
      `mode:${(statSync(file).mode & 0o777).toString(8)}`,
      `in-args:${args.join(' ').includes(credential)}`,
      `allowed:${args.includes('mcp__octo__search_documents')}`,
    ]
  }
  if (question.includes('#ambiente')) {
    answer.missing = Object.keys(process.env).filter((name) => /^(ANTHROPIC_|CLAUDE)/.test(name))
    answer.missing.push(`rules:${args.join(' ').includes('REGOLA-DI-PROVA')}`)
    answer.missing.push(
      `args:${args.includes('--restricted') && args.includes('--strict-mcp-config')}`,
    )
  }
  emit({
    type: 'result',
    is_error: false,
    result: 'ok',
    structured_output: answer,
    // As the real one: what the run used, with the cache of the prompt counted apart.
    ...(question.includes('#senza-uso')
      ? {}
      : {
          usage: { input_tokens: 1200, output_tokens: 85, cache_read_input_tokens: 400 },
          total_cost_usd: 0.0123,
        }),
  })
}
