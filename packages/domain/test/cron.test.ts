import { describe, expect, it } from 'vitest'
import { nextCronTime } from '../src/cron.ts'

const after = (line: string, from: string): string | null =>
  nextCronTime(line, new Date(from))?.toISOString() ?? null

describe('the next time of a cron line, in UTC as the queue reads it', () => {
  it('is the next quarter of an hour, never the minute it is asked at', () => {
    expect(after('*/15 * * * *', '2026-12-11T10:07:30Z')).toBe('2026-12-11T10:15:00.000Z')
    expect(after('*/15 * * * *', '2026-12-11T10:15:00Z')).toBe('2026-12-11T10:30:00.000Z')
    expect(after('*/15 * * * *', '2026-12-31T23:50:00Z')).toBe('2027-01-01T00:00:00.000Z')
  })

  it('reads lists, ranges and steps inside a range', () => {
    expect(after('5,35 8-18 * * *', '2026-12-11T18:40:00Z')).toBe('2026-12-12T08:05:00.000Z')
    expect(after('0 8-18/5 * * *', '2026-12-11T09:00:00Z')).toBe('2026-12-11T13:00:00.000Z')
  })

  it('takes the day of the week, Sunday as 0 or 7, and either day when both are told', () => {
    // 11 December 2026 is a Friday.
    expect(after('0 9 * * 1-5', '2026-12-11T09:00:00Z')).toBe('2026-12-14T09:00:00.000Z')
    expect(after('0 9 * * 7', '2026-12-11T09:00:00Z')).toBe('2026-12-13T09:00:00.000Z')
    expect(after('0 9 20 * 0', '2026-12-11T09:00:00Z')).toBe('2026-12-13T09:00:00.000Z')
  })

  it('finds a day that comes once a year, and a leap day', () => {
    expect(after('0 0 1 1 *', '2026-12-11T09:00:00Z')).toBe('2027-01-01T00:00:00.000Z')
    expect(after('0 0 29 2 *', '2026-12-11T09:00:00Z')).toBe('2028-02-29T00:00:00.000Z')
  })

  it('says nothing of a line it cannot read, or of a day that never comes', () => {
    for (const line of ['', '* * * *', '60 * * * *', '*/0 * * * *', '5-1 * * * *', 'a * * * *']) {
      expect(after(line, '2026-12-11T09:00:00Z')).toBeNull()
    }
    expect(after('0 0 31 2 *', '2026-12-11T09:00:00Z')).toBeNull()
  })
})
