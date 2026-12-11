// One-off tool: makes Octo forget the meetings of the last days of a project, so that the next
// «Fai leggere le riunioni a Claude» reads them again with the current prompt.
// Dry run by default; `--apply` writes the register after saving a copy next to it.
//
//   node output/forget-recent-meetings.ts <project folder> [--days 7] [--apply]
//   node output/forget-recent-meetings.ts <project folder> --restore <copy>

import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import {
  forgetMeeting,
  MEETING_META_FILE,
  type OpenPointRegister,
  parseMeetingMeta,
} from '../packages/domain/src/index.ts'

const MEETINGS_FOLDER = '_octo/riunioni'
const REGISTER_FILE = '_octo/.impostazioni/open-point.json'
const DAY_MS = 24 * 60 * 60 * 1000

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    days: { type: 'string', default: '7' },
    apply: { type: 'boolean', default: false },
    restore: { type: 'string' },
  },
})

const project = positionals[0]
if (!project) {
  console.error(
    'Uso: node output/forget-recent-meetings.ts <cartella progetto> [--days 7] [--apply]',
  )
  process.exit(1)
}
const registerFile = join(project, REGISTER_FILE)

if (values.restore) {
  copyFileSync(values.restore, registerFile)
  console.log(`Ripristinato ${registerFile} da ${values.restore}`)
  process.exit(0)
}

const register = JSON.parse(readFileSync(registerFile, 'utf8')) as OpenPointRegister
const since = Date.now() - Number(values.days) * DAY_MS

const recent = readdirSync(join(project, MEETINGS_FOLDER), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((entry) => {
    const folder = `${MEETINGS_FOLDER}/${entry.name}`
    const metaFile = join(project, folder, MEETING_META_FILE)
    if (!existsSync(metaFile)) return []
    const meeting = parseMeetingMeta(
      `${folder}/${MEETING_META_FILE}`,
      readFileSync(metaFile, 'utf8'),
    )
    return meeting && Date.parse(meeting.started) >= since ? [meeting] : []
  })
  .filter((meeting) => register.readMeetings.includes(meeting.id))
  .sort((a, b) => a.started.localeCompare(b.started))

let next = register
for (const meeting of recent) next = forgetMeeting(next, meeting.id, meeting.folder)

const before = new Set(register.points.map((point) => point.id))
const after = new Map(next.points.map((point) => [point.id, point]))
const removed = register.points.filter((point) => !after.has(point.id))
const reopened = next.points.filter(
  (point) =>
    before.has(point.id) &&
    point.state === 'open' &&
    register.points.find((old) => old.id === point.id)?.state !== 'open',
)

console.log(`Riunioni da rileggere (${recent.length}):`)
for (const meeting of recent) console.log(`  ${meeting.started.slice(0, 10)}  ${meeting.title}`)
console.log(`\nPunti che spariscono (${removed.length}):`)
for (const point of removed) {
  console.log(
    `  [${point.state}${point.origin === 'claude' ? '' : `, ${point.origin}`}] ${point.title}`,
  )
}
console.log(`\nPunti che tornano aperti (${reopened.length}):`)
for (const point of reopened) console.log(`  ${point.title}`)

if (!values.apply) {
  console.log('\nProva a secco: nulla è stato scritto. Aggiungi --apply per applicare.')
  process.exit(0)
}
const backup = `${registerFile}.prima-${new Date().toISOString().replace(/[:.]/g, '-')}`
copyFileSync(registerFile, backup)
writeFileSync(registerFile, `${JSON.stringify(next, null, 2)}\n`)
console.log(`\nScritto ${registerFile}\nCopia: ${backup}`)
console.log(
  `Per tornare indietro: node output/forget-recent-meetings.ts ${project} --restore ${backup}`,
)
