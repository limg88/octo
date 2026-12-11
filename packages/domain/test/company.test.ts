import { describe, expect, it } from 'vitest'
import { buKey, delegateAddress, indicatorsOf, isPeriod, managedUnits } from '../src/index.ts'

describe('the business units a person is responsible for', () => {
  it('reads them from the roles of the app, whatever the case, each once', () => {
    expect(
      managedUnits(['Octo.Bu.Delivery Nord', 'octo.bu.delivery nord ', 'Altro.Ruolo']),
    ).toEqual(['delivery nord'])
    expect(managedUnits(['Octo.Bu.', 'Octo.Bu'])).toEqual([])
    expect(buKey('  Delivery Nord ')).toBe('delivery nord')
  })
})

describe('the address of a delegate', () => {
  it('is kept in lower case, and is nothing when it is not an address', () => {
    expect(delegateAddress(' Lucia@Example.test ')).toBe('lucia@example.test')
    expect(delegateAddress('lucia')).toBeNull()
    expect(delegateAddress('lucia@example')).toBeNull()
    expect(delegateAddress(`${'a'.repeat(250)}@example.test`)).toBeNull()
  })
})

describe('the indicators of a project', () => {
  const published = { period: '2026-11', at: '2026-11-21T10:00:00.000Z' }

  it('are sums and ratios of what the company system says, code by code', () => {
    const indicators = indicatorsOf(
      [
        { code: 'PRJ000202', name: 'Borea', ordered: 10000, invoiced: 2500.5, recognized: 4000 },
        { code: 'PRJ000101', name: 'Aurora', ordered: 40000, invoiced: 10000, recognized: 30000 },
      ],
      published,
    )

    expect(indicators.period).toBe('2026-11')
    expect(indicators.codes.map((code) => code.code)).toEqual(['PRJ000101', 'PRJ000202'])
    expect(indicators.codes[0]).toMatchObject({ toInvoice: 30000, recognizedShare: 0.75 })
    expect(indicators.codes[1]).toMatchObject({ toInvoice: 7499.5, recognizedShare: 0.4 })
    expect(indicators.total).toEqual({
      ordered: 50000,
      invoiced: 12500.5,
      recognized: 34000,
      toInvoice: 37499.5,
      recognizedShare: 0.68,
    })
  })

  it('say nothing where the company system says nothing, and never divide by nothing', () => {
    const indicators = indicatorsOf(
      [
        { code: 'A', name: '', ordered: null, invoiced: 100, recognized: null },
        { code: 'B', name: '', ordered: 0, invoiced: null, recognized: 5 },
      ],
      published,
    )

    expect(indicators.codes[0]).toMatchObject({ toInvoice: null, recognizedShare: null })
    expect(indicators.codes[1]).toMatchObject({ toInvoice: null, recognizedShare: null })
    expect(indicators.total).toMatchObject({ ordered: 0, invoiced: 100, toInvoice: -100 })
    expect(indicatorsOf([], null)).toMatchObject({ period: null, publishedAt: null, codes: [] })
    expect(indicatorsOf([], null).total.ordered).toBeNull()
  })

  it('knows a period from anything else', () => {
    expect(isPeriod('2026-11')).toBe(true)
    expect(isPeriod('2026-13')).toBe(false)
    expect(isPeriod('novembre')).toBe(false)
  })
})
