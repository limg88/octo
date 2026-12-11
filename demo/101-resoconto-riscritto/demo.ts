// Demo 101: a report rewritten in Brainy is read again. The reading brings its new text and its
// new revision; the closing of the day, which had read the meeting, reads it again because the
// revision changed; a report that did not change is not read twice.
// Usage: node demo/101-resoconto-riscritto/demo.ts <work folder>
import {
  createDayClosing,
  createOpenPoints,
  importedMeetings,
  type ProposedClosing,
} from '../../packages/application/src/index.ts'
import {
  createFsEvidenceReader,
  createFsMemoryWriter,
  createFsOpenPointStore,
  createFsProjectFiles,
} from '../../packages/infrastructure/src/index.ts'
import {
  KICKOFF_FOLDER,
  KICKOFF_ID,
  ok,
  openStage,
  SHARED,
  say,
  step,
} from '../lib/linked-stage.ts'

const [work] = process.argv.slice(2)
if (!work) throw new Error('usage: demo.ts <work folder>')
const stage = await openStage(work)
const { brainy, linked, aurora } = stage
const REPORT = `${KICKOFF_FOLDER}/report.md`
const revisionOf = async (): Promise<string> =>
  /^revisione: "(.*)"$/m.exec(await stage.text(`${KICKOFF_FOLDER}/_meta.md`))?.[1] ?? ''

try {
  step('Una riunione di ieri, letta dal server')
  await stage.spaceOfAurora()
  brainy.addMeeting(brainy.archiveId, {
    id: KICKOFF_ID,
    title: 'Kickoff Aurora',
    day: '2026-11-10',
    project: 'Aurora',
    body: '## Azioni\n\nAmbiente di collaudo: ancora da consegnare.',
  })
  stage.setClock('2026-11-11T08:00:00.000Z')
  await linked.read(SHARED)
  const first = await revisionOf()
  say(`revisione del resoconto: ${first}`)

  // The closing of the day as the server runs it, with a scripted reader in place of Claude.
  const files = createFsProjectFiles()
  const clock = { now: () => new Date('2026-11-11T16:00:00.000Z') }
  const points = createOpenPoints({
    store: createFsOpenPointStore(),
    writer: createFsMemoryWriter(),
    clock,
  })
  const read: string[][] = []
  const closing = createDayClosing({
    points,
    meetings: { imported: (project) => importedMeetings(files, project) },
    files,
    reader: {
      closing: async (asked): Promise<ProposedClosing> => {
        read.push(asked.meetings.flatMap((meeting) => meeting.files))
        const [point] = asked.points
        const done = (await stage.text(REPORT)).includes('consegnato')
        return {
          verdicts:
            point && done
              ? [
                  {
                    id: point.id,
                    outcome: 'resolved',
                    said: 'Consegnato.',
                    path: REPORT,
                    quote: 'consegnato questa mattina',
                  },
                ]
              : [],
          points: [],
        }
      },
    },
    evidence: createFsEvidenceReader(),
    clock,
  })
  await points.add(aurora, { title: 'Ambiente di collaudo', owner: 'Luca' })

  step('La chiusura della giornata legge il resoconto: il punto resta aperto')
  const closed = await closing.close(aurora, { held: [] })
  say(`riunioni lette: ${closed.readMeetings.join(', ')}`)
  ok(read.length === 1 && read[0]?.includes(REPORT) === true, 'il resoconto è stato letto')
  ok(closed.points[0]?.state === 'open', '«Ambiente di collaudo» resta aperto')
  ok(closed.readMeetings[0] === `${KICKOFF_ID}@${first}`, 'letta a quella revisione')

  step('Rifatta subito, la chiusura non rilegge ciò che non è cambiato')
  await closing.close(aurora, { held: [] })
  ok(read.length === 1, 'nessuna seconda lettura')

  step('Il resoconto viene riscritto in Brainy')
  brainy.rewrite(KICKOFF_ID, '## Azioni\n\nAmbiente di collaudo: consegnato questa mattina.')
  stage.setClock('2026-11-11T12:00:00.000Z')
  const [reading] = await linked.read(SHARED)
  const second = await revisionOf()
  say(`revisione del resoconto: ${second}`)
  ok(reading?.outcome === 'read', 'la lettura lo riporta')
  ok(second !== first, 'la revisione è cambiata')
  ok((await stage.text(REPORT)).includes('consegnato questa mattina'), 'il testo è quello nuovo')

  step('La chiusura lo rilegge, e questa volta il punto si chiude sulle sue parole')
  ok(
    (await closing.look(aurora, [])).unread.join() === KICKOFF_ID,
    'la riunione è di nuovo da leggere',
  )
  const again = await closing.close(aurora, { held: [] })
  say(`riunioni lette: ${again.readMeetings.join(', ')}`)
  ok(read.length === 2, 'riletta')
  ok(again.points[0]?.state === 'resolved', '«Ambiente di collaudo» è risolto')
  ok(again.points[0]?.closing?.verified === true, 'sulle parole verificate nel resoconto nuovo')
  console.log('\nDemo 101 riuscita.')
} finally {
  await stage.close()
}
