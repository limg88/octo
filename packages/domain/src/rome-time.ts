// Calendar dates in this product are days in Italy: stored as midnight Europe/Rome.

/** The time zone dates are stored in and shown in, wherever the server and the browser are. */
export const PRODUCT_TIME_ZONE = 'Europe/Rome'

const ROME = new Intl.DateTimeFormat('en-GB', {
  timeZone: PRODUCT_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
})

/** Offset of Europe/Rome from UTC at an instant, in milliseconds. */
function romeOffsetMs(at: Date): number {
  const p: Record<string, number> = {}
  for (const part of ROME.formatToParts(at)) {
    if (part.type !== 'literal') p[part.type] = Number(part.value)
  }
  const asUtc = Date.UTC(
    p.year as number,
    (p.month as number) - 1,
    p.day as number,
    p.hour as number,
    p.minute as number,
    p.second as number,
  )
  return asUtc - Math.floor(at.getTime() / 1000) * 1000
}

/** Whether year, month (1-12) and day name a real calendar day. */
export function isCalendarDate(year: number, month: number, day: number): boolean {
  if (![year, month, day].every(Number.isInteger)) return false
  const probe = new Date(Date.UTC(year, month - 1, day))
  probe.setUTCFullYear(year) // years 0-99 would otherwise map to 1900-1999
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  )
}

/**
 * Midnight Europe/Rome of a calendar day (already validated). Midnight is never inside a clock
 * change in Rome (they happen at 02:00/03:00), so one refinement of the offset is exact.
 */
export function romeMidnight(year: number, month: number, day: number): Date {
  const wallAsUtc = Date.UTC(year, month - 1, day)
  const firstGuess = wallAsUtc - romeOffsetMs(new Date(wallAsUtc))
  return new Date(wallAsUtc - romeOffsetMs(new Date(firstGuess)))
}

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: PRODUCT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The calendar day (`yyyy-mm-dd`) of an instant in Europe/Rome. */
export function romeDateString(at: Date): string {
  const p: Record<string, string> = {}
  for (const part of DAY.formatToParts(at)) p[part.type] = part.value
  return [p.year, p.month, p.day].join('-')
}

const WALL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const WALL_TIME = /^(\d{1,2}):(\d{2})$/
const HOURS_PER_DAY = 24
const MINUTES_PER_HOUR = 60
const MINUTE_MS = 60_000

/**
 * The instant a clock in Italy showed a day and an hour written without a zone (`YYYY-MM-DD`,
 * `HH:MM`); midnight when no hour is given. Null when the day or the hour is not a real one. In
 * the hour that comes twice when the clocks go back, the first of the two.
 */
export function romeInstant(day: string, time: string | null): Date | null {
  const date = WALL_DAY.exec(day.trim())
  if (!date) return null
  const [year, month, dayOfMonth] = [Number(date[1]), Number(date[2]), Number(date[3])]
  if (!isCalendarDate(year, month, dayOfMonth)) return null
  const clock = time === null || time.trim() === '' ? ['', '0', '0'] : WALL_TIME.exec(time.trim())
  if (!clock) return null
  const [hours, minutes] = [Number(clock[1]), Number(clock[2])]
  if (hours >= HOURS_PER_DAY || minutes >= MINUTES_PER_HOUR) return null
  const wallAsUtc = Date.UTC(year, month - 1, dayOfMonth, hours, minutes)
  const firstGuess = wallAsUtc - romeOffsetMs(new Date(wallAsUtc))
  const instant = new Date(wallAsUtc - romeOffsetMs(new Date(firstGuess)))
  // The hour that comes twice: the offset of an hour earlier gives the first passage.
  const earlier = new Date(instant.getTime() - MINUTES_PER_HOUR * MINUTE_MS)
  const sameWall = earlier.getTime() + romeOffsetMs(earlier) === wallAsUtc
  return sameWall ? earlier : instant
}
