// Adds to the demo project what shows the triage of the mail in «Oggi»: a request a colleague
// answered in full, one answered in part, a mail to many that names nobody, a mail of the PM that
// asks an answer by today, and two open points, one of which a mail of a colleague closes.
// With `nuova` it adds only a later mail to the conversation answered in part.
// Usage: node demo/lib/fake-mail-triage.ts <project folder> <mail folder> [nuova]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  addOpenPoint,
  NO_OPEN_POINTS,
  type OpenPointRegister,
  previousWorkday,
  romeDateString,
} from '../../packages/domain/src/index.ts'
import {
  addFakeMail,
  type FakeMail,
} from '../../packages/infrastructure/test/support/mail-folder.ts'

const [project, mailRoot, what] = process.argv.slice(2)
if (!project || !mailRoot) {
  throw new Error('usage: fake-mail-triage.ts <project folder> <mail folder> [nuova]')
}

const HOUR_MS = 60 * 60 * 1000
const hoursAgo = (hours: number): Date => new Date(Date.now() - hours * HOUR_MS)

const PM = 'Paola Verdi <pm@example.test>'
const CLIENT = 'Carla Bianchi <carla@cliente.example>'
const TECH = 'Luca Neri <luca@cliente.example>'
const OURS = 'Rossi Mario <m.rossi@fornitore.example>'
const MANY = `${PM}, ${OURS}, ${TECH}`
const INBOX = 'Posta in arrivo'
const SENT = 'Posta inviata'

/** Today as a mail of the PM writes it: «martedì 1 dicembre». */
const todayInWords = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
}).format(new Date())

const mail = (
  id: number,
  hours: number,
  message: NonNullable<FakeMail['message']>,
  folder = INBOX,
): FakeMail => ({ id, folder, receivedAt: hoursAgo(hours), message })

const CREDENTIALS = 'Aurora: credenziali dell’ambiente di prova'
const CASES = 'Aurora: elenco dei casi di prova'

const MAILS: FakeMail[] = [
  // Asked of the PM by name; a colleague answers the client with what was asked.
  mail(61, 26, {
    messageId: 'credenziali@cliente.example',
    from: CLIENT,
    to: MANY,
    subject: CREDENTIALS,
    html: '<p>Paola, ci mandi le credenziali dell’ambiente di prova per il collaudo?</p>',
  }),
  mail(62, 20, {
    messageId: 'credenziali-risposta@fornitore.example',
    inReplyTo: 'credenziali@cliente.example',
    from: OURS,
    to: CLIENT,
    subject: `R: ${CREDENTIALS}`,
    html: '<p>Ciao Carla, ecco le credenziali dell’ambiente di prova, in allegato a questa mail.</p>',
  }),
  // Asked of the PM by name; a colleague only says he will look into it.
  mail(63, 25, {
    messageId: 'casi@cliente.example',
    from: CLIENT,
    to: MANY,
    subject: CASES,
    html: '<p>Paola, ci mandi l’elenco dei casi di prova firmato?</p>',
  }),
  mail(64, 19, {
    messageId: 'casi-risposta@fornitore.example',
    inReplyTo: 'casi@cliente.example',
    from: OURS,
    to: CLIENT,
    subject: `R: ${CASES}`,
    html: '<p>Ciao Carla, ci guardo io e ti faccio sapere.</p>',
  }),
  // Written to many, naming nobody: in doubt it is not the PM's.
  mail(65, 8, {
    messageId: 'log@cliente.example',
    from: TECH,
    to: MANY,
    subject: 'Aurora: errore nei log di notte',
    html: '<p>Nei log di Aurora di stanotte compare un errore di connessione: qualcuno può guardare?</p>',
  }),
  // A mail of the PM that asks an answer by today, written yesterday.
  mail(
    66,
    20,
    {
      messageId: 'rilascio@example.test',
      from: PM,
      to: CLIENT,
      subject: 'Aurora: data del rilascio',
      html: `<p>Carla, mi confermi la data del rilascio entro ${todayInWords}?</p>`,
    },
    SENT,
  ),
]

/** A later mail of the client in the conversation answered in part: it reopens what was done. */
const NEW_MAIL = mail(67, 0, {
  messageId: 'casi-sollecito@cliente.example',
  inReplyTo: 'casi@cliente.example',
  from: CLIENT,
  to: MANY,
  subject: `R: ${CASES}`,
  html: '<p>Paola, l’elenco dei casi di prova ci serve per giovedì: riesci a mandarlo?</p>',
})

if (what === 'nuova') {
  addFakeMail(mailRoot, [NEW_MAIL])
  console.log(`Una mail nuova in «${CASES}»: in Octo premi «Leggi ora».`)
} else {
  addFakeMail(mailRoot, MAILS)
  const today = romeDateString(new Date())
  const twoDaysAgo = previousWorkday(previousWorkday(today))
  let register: OpenPointRegister = NO_OPEN_POINTS
  for (const [title, owner] of [
    ['Credenziali dell’ambiente di prova al cliente', 'Rossi Mario'],
    ['Elenco dei casi di prova firmato', 'Bianchi Anna'],
  ] as const) {
    register = addOpenPoint(register, { title, owner, origin: 'pm' }, twoDaysAgo)
  }
  const settings = join(project, '_octo', '.impostazioni')
  mkdirSync(settings, { recursive: true })
  writeFileSync(join(settings, 'open-point.json'), JSON.stringify(register, null, 1))
  console.log(`${MAILS.length} mail in più in ${mailRoot} e due open point nel registro`)
}
