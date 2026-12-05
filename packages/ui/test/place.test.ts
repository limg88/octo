import { describe, expect, it } from 'vitest'
import { memoryAddresses, placeOf, placePath, placeTitle } from '../src/place.ts'

describe('the address of a place of Octo', () => {
  it('names the project, the section and what is open in it', () => {
    expect(placePath({ projectId: 'p-1', section: 'ask', item: 'chat 7' })).toBe(
      '/progetti/p-1/chiedi/chat%207',
    )
    expect(placePath({ projectId: 'p-1', section: 'sources', item: null })).toBe(
      '/progetti/p-1/impostazioni',
    )
    expect(placePath({ projectId: null, section: 'today', item: null })).toBe('/')
  })

  it('is read back as the same place', () => {
    for (const place of [
      { projectId: 'p/1', section: 'deliverables', item: 'd-9' },
      { projectId: 'prova', section: 'sheet', item: 'ore' },
      { projectId: 'prova', section: 'today', item: null },
    ] as const) {
      expect(placeOf(placePath(place))).toEqual(place)
    }
  })

  it('reads a project with no section as its first page, and anything else as no place', () => {
    expect(placeOf('/progetti/p-1')).toEqual({ projectId: 'p-1', section: null, item: null })
    expect(placeOf('/progetti/p-1/')).toEqual({ projectId: 'p-1', section: null, item: null })
    expect(placeOf('/')).toBeNull()
    expect(placeOf('/progetti/p-1/altro')).toEqual({ projectId: 'p-1', section: null, item: null })
    expect(placeOf('/progetti/%E0%A4%A/chiedi')).toBeNull()
    expect(placeOf('/altrove/p-1/chiedi')).toBeNull()
  })

  it('gives the tab a title that says where the person is', () => {
    expect(placeTitle('Chiedi', 'DEEM')).toBe('Chiedi · DEEM · Octo')
    expect(placeTitle(null, null)).toBe('Octo')
  })
})

describe('the addresses kept in memory, where there is no address bar', () => {
  it('remember where the app went and tell nobody', () => {
    const addresses = memoryAddresses()
    expect(addresses.path()).toBe('/')
    addresses.go('/progetti/p-1/chiedi', 'push')
    expect(addresses.path()).toBe('/progetti/p-1/chiedi')
    addresses.title('x')
    const stop = addresses.onBack(() => undefined)
    stop()
  })
})
