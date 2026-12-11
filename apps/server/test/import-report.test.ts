import { describe, expect, it } from 'vitest'
import { reportLines } from '../src/import-folder.ts'

const report = {
  dryRun: false,
  added: 2,
  changed: 0,
  unchanged: 0,
  byKind: { mail: 2 },
  originals: 0,
  rules: 'none' as const,
  skipped: [] as Array<{ path: string; reason: string }>,
}

describe('the report of an import, as a person reads it', () => {
  it('says that nothing was left out, with no list announced and not given', () => {
    const lines = reportLines(report)
    expect(lines).toContain('Scartati: nessuno.')
    expect(lines.some((line) => line.endsWith(':'))).toBe(false)
  })

  it('lists what was left out under its count', () => {
    const lines = reportLines({ ...report, skipped: [{ path: 'a.bin', reason: 'unreadable' }] })
    expect(lines.slice(-2)).toEqual(['Scartati 1:', '  a.bin (unreadable)'])
  })
})
