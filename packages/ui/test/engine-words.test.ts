import { describe, expect, it } from 'vitest'
import { engineWords } from '../src/engine-words.ts'
import { errorText, messages, sayServerWords } from '../src/messages.ts'

describe('the words of a server, where who evaluates is the model the server was given', () => {
  it('name the model in place of Claude, with the article the sentence asks for', () => {
    const said = engineWords({
      never: 'Claude non ha ancora letto le riunioni di questo progetto',
      by: 'da Claude',
      ask: 'Chiedi a Claude di cercare rischi',
      of: (when: string) => `Valutazione di Claude del ${when}`,
      inside: {
        both: 'Che cosa valuta Claude e che cosa calcola Octo. Claude propone, tu decidi.',
        own: 'Claude: non chiede un’azione',
      },
      list: ['secondo Claude', 'Proposti da Claude'],
    })

    expect(said.never).toBe('Il modello non ha ancora letto le riunioni di questo progetto')
    expect(said.by).toBe('dal modello')
    expect(said.ask).toBe('Chiedi al modello di cercare rischi')
    expect(said.of('5/12')).toBe('Valutazione del modello del 5/12')
    expect(said.inside.both).toBe(
      'Che cosa valuta il modello e che cosa calcola Octo. Il modello propone, tu decidi.',
    )
    expect(said.inside.own).toBe('Il modello: non chiede un’azione')
    expect(said.list).toEqual(['secondo il modello', 'Proposti dal modello'])
  })

  it('leave Claude Code, the program of a computer, with its name, and change the texts in place', () => {
    const texts = { missing: 'Serve Claude Code su questo computer.', count: 3, none: null }
    const said = engineWords(texts)

    expect(said).toBe(texts)
    expect(said).toEqual({ missing: 'Serve Claude Code su questo computer.', count: 3, none: null })
  })
})

describe('the texts of Octo on a server', () => {
  it('say the model wherever they said Claude, errors included', () => {
    const risks = messages.risks
    sayServerWords()

    expect(risks.propose).toBe('Chiedi al modello di cercare rischi')
    expect(errorText('agent_failed')).toBe('Il modello non ha risposto. Riprova fra poco.')
    expect(risks.candidates).toBe('Proposti dal modello')
    expect(messages.projectRules.intro).not.toMatch(/CLAUDE|desktop|cartella/)
  })

  it('do not ask the person for what the server reads by itself', () => {
    sayServerWords()

    // On a server nobody says where timesheets are: «Indica dove sono» asked for a field that is not there.
    expect(errorText('hours_sources_not_set')).not.toMatch(/Indica/)
    expect(errorText('forecast_timesheet_not_set')).not.toMatch(/Indica/)
    expect(errorText('hours_sources_not_set')).toMatch(/server/)
  })

  it('say who brings the timesheets there: the remote reader, not NetSuite read from a computer', () => {
    sayServerWords()

    const missing = messages.forecast.unreadMonths('2026-10, 2026-12')
    expect(missing).toMatch(/^Timesheet non completi sul server: 2026-10, 2026-12\./)
    expect(missing).toMatch(/lettore remoto/)
    expect(missing).not.toMatch(/NetSuite|qui non c’è riuscito/)
    expect(messages.forecast.gap.unread_months('PRJ000001', '2026-10')).not.toMatch(/NetSuite/)
  })
})
