import { describe, expect, it } from 'vitest'
import { errorText, messages } from '../src/messages.ts'

describe('the words a person reads on the server', () => {
  it('says how far the next reading is in the unit a person counts in', () => {
    const next = messages.today.nextReading
    expect(next(59)).toBe('Prossima lettura fra 59 minuti')
    expect(next(60)).toBe('Prossima lettura fra 1 ora')
    expect(next(130)).toBe('Prossima lettura fra 2 ore')
    expect(next(24 * 60)).toBe('Prossima lettura fra 1 giorno')
    expect(next(30234)).toBe('Prossima lettura fra 21 giorni')
  })

  it('counts the bugs of the dashboard in the singular and says none as none', () => {
    const relation = messages.dashboard.relation
    expect(relation(2, 1, 0, 30)).toBe(
      'Aperti: 2, in lavorazione o in verifica; 1 di questi è fermo da oltre 30 giorni. Nessun bug validato in attesa di rilascio.',
    )
    expect(relation(3, 2, 1, 30)).toBe(
      'Aperti: 3, in lavorazione o in verifica; 2 di questi sono fermi da oltre 30 giorni. Il bug validato non è più aperto: aspetta il rilascio.',
    )
    expect(relation(3, 0, 2, 30)).toBe(
      'Aperti: 3, in lavorazione o in verifica; nessuno è fermo da oltre 30 giorni. I 2 validati non sono più aperti: aspettano il rilascio.',
    )
  })

  it('says what a button is doing in words that fit the button', () => {
    const { draftingReminder, draftReminder } = messages.dashboard
    expect(draftingReminder.length).toBeLessThanOrEqual(draftReminder.length)
  })

  it('names what is missing without speaking of a computer or of the provider alone', () => {
    expect(errorText('secret_missing')).not.toMatch(/computer/)
    expect(errorText('engine_not_configured')).toMatch(/modello/)
  })
})

describe('what is said of a reading of the hours', () => {
  const text = messages.hours

  it('says one thing in the singular, and when it was read without «alle» before a date', () => {
    expect(text.sources(1, 1)).toBe('Letto 1 file di timesheet e 1 di ore del tracker')
    expect(text.sources(2, 0)).toBe('Letti 2 file di timesheet e 0 di ore del tracker')
    expect(text.trackerRead(1, '2026-12', '11/12/26, 07:38')).toBe(
      'Letta 1 registrazione di ore (2026-12) · 11/12/26, 07:38',
    )
    expect(text.trackerRead(4, '2026-12', '11/12/26, 07:38')).toBe(
      'Lette 4 registrazioni di ore (2026-12) · 11/12/26, 07:38',
    )
    expect(text.timesheetsRead(1, '2026-11', '11/12/26, 07:38')).toBe(
      'Letta 1 riga di timesheet (2026-11) · 11/12/26, 07:38',
    )
    expect(text.timesheetsRead(3, '2026-11', '11/12/26, 07:38')).toBe(
      'Lette 3 righe di timesheet (2026-11) · 11/12/26, 07:38',
    )
  })
})
