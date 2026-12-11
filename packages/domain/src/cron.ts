const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS
/** A leap day comes back within eight years; past that, a day never comes. */
const HORIZON_DAYS = 8 * 366 + 1
const SUNDAY_AGAIN = 7

type Field = { min: number; max: number }
const MINUTE: Field = { min: 0, max: 59 }
const HOUR: Field = { min: 0, max: 23 }
const DAY: Field = { min: 1, max: 31 }
const MONTH: Field = { min: 1, max: 12 }
const WEEKDAY: Field = { min: 0, max: SUNDAY_AGAIN }

const numberOf = (text: string): number | null => (/^\d+$/.test(text) ? Number(text) : null)

/** The values one part of a field allows (`*`, `7`, `1-5`, with or without `/step`), or null. */
function partOf(text: string, field: Field): number[] | null {
  const [range = '', stepText, ...rest] = text.split('/')
  if (rest.length > 0) return null
  const step = stepText === undefined ? 1 : numberOf(stepText)
  if (step === null || step < 1) return null
  const [fromText = '', toText, ...more] = range === '*' ? [] : range.split('-')
  if (more.length > 0) return null
  const from = range === '*' ? field.min : numberOf(fromText)
  const single = range !== '*' && toText === undefined && stepText === undefined
  const to =
    range === '*' ? field.max : single ? from : toText === undefined ? field.max : numberOf(toText)
  if (from === null || to === null || from < field.min || to > field.max || from > to) return null
  const values: number[] = []
  for (let value = from; value <= to; value += step) values.push(value)
  return values
}

/** The values a field allows, or null when it cannot be read. */
function valuesOf(text: string, field: Field): Set<number> | null {
  const values = new Set<number>()
  for (const part of text.split(',')) {
    const found = partOf(part, field)
    if (found === null) return null
    for (const value of found) values.add(value)
  }
  return values
}

/**
 * The first time after `after` a cron line of five fields names, in UTC; null for a line that
 * cannot be read or that names a day that never comes. When both the day of the month and the
 * day of the week are told, either is enough, as cron has it.
 */
export function nextCronTime(line: string, after: Date): Date | null {
  const fields = line.trim().split(/\s+/)
  if (fields.length !== 5) return null
  const [minuteText = '', hourText = '', dayText = '', monthText = '', weekdayText = ''] = fields
  const minutes = valuesOf(minuteText, MINUTE)
  const hours = valuesOf(hourText, HOUR)
  const days = valuesOf(dayText, DAY)
  const months = valuesOf(monthText, MONTH)
  const weekdays = valuesOf(weekdayText, WEEKDAY)
  if (!minutes || !hours || !days || !months || !weekdays) return null
  if (weekdays.has(SUNDAY_AGAIN)) weekdays.add(0)
  const anyDay = dayText === '*'
  const anyWeekday = weekdayText === '*'
  const dayAllowed = (date: Date): boolean => {
    if (!months.has(date.getUTCMonth() + 1)) return false
    const byDay = days.has(date.getUTCDate())
    const byWeekday = weekdays.has(date.getUTCDay())
    if (anyDay) return byWeekday
    return anyWeekday ? byDay : byDay || byWeekday
  }

  const first = new Date(Math.floor(after.getTime() / MINUTE_MS) * MINUTE_MS + MINUTE_MS)
  const midnight = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate())
  const hoursInOrder = [...hours].sort((a, b) => a - b)
  const minutesInOrder = [...minutes].sort((a, b) => a - b)
  for (let day = 0; day < HORIZON_DAYS; day += 1) {
    const start = midnight + day * DAY_MS
    if (!dayAllowed(new Date(start))) continue
    for (const hour of hoursInOrder) {
      for (const minute of minutesInOrder) {
        const at = start + (hour * 60 + minute) * MINUTE_MS
        if (at >= first.getTime()) return new Date(at)
      }
    }
  }
  return null
}
