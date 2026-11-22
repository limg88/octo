// The remote reader of the company system: a small program on a host inside the network the
// warehouse is reached from. It reads the warehouse with the read-only account of that host and
// publishes to the server, outbound only. It keeps nothing: run at its hours by the host.
// Usage: node apps/server/src/remote.ts [YYYY-MM]   (default: the month that runs)
import { forecastMonthsBetween, romeDateString } from '@octo/domain'
import { createWarehouseCompanyReader } from '@octo/infrastructure'
import { remoteConfigOf } from './config.ts'
import { createHttpPublishingServer, publishCompany } from './remote-reading.ts'

const MONTH_CHARS = 7
const LOOPBACK = { address: '127.0.0.1', family: 4 as const }
const config = remoteConfigOf(process.env)
const period = process.argv[2] ?? romeDateString(new Date()).slice(0, MONTH_CHARS)

const outcomes = await publishCompany(
  createHttpPublishingServer(config.serverUrl, config.publisherKey),
  createWarehouseCompanyReader(
    config.warehouse,
    // Demos and tests only: every name of a warehouse leads to this computer.
    config.allowLoopback ? { allowLoopback: true, resolveHost: async () => [LOOPBACK] } : {},
  ),
  period,
  // Every month from the first day read to the one that runs.
  forecastMonthsBetween(config.warehouse.since.slice(0, MONTH_CHARS), period),
)
for (const { projectId, outcome, files, error } of outcomes) {
  console.log(
    `${projectId}: ${outcome}${outcome === 'published' ? `, ${files} file(s)` : ''}${error ? ` (${error})` : ''}`,
  )
}
process.exit(outcomes.some((one) => one.outcome === 'failed') ? 1 : 0)
