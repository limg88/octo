import { describe, expect, it } from 'vitest'
import { createTurns } from '../src/turns.ts'

describe('the turns of the readings of a server', () => {
  it('lets one reading of a kind run for a project at a time, and says whose it is', async () => {
    const turns = createTurns()
    let end: (value: string) => void = () => {}
    const first = turns.take('tracker', 'aurora', 'Dario Delegato', () => {
      return new Promise<string>((resolve) => {
        end = resolve
      })
    })

    expect(turns.running('tracker', 'aurora')).toEqual({ by: 'Dario Delegato' })
    await expect(
      turns.take('tracker', 'aurora', 'Paola Verdi', async () => 'second'),
    ).rejects.toMatchObject({ code: 'source_busy' })
    // Another kind of reading, and another project, have their own turn.
    expect(turns.running('hours', 'aurora')).toBeNull()
    expect(await turns.take('tracker', 'boreale', 'Paola Verdi', async () => 'other')).toBe('other')

    end('first')
    expect(await first).toBe('first')
    expect(turns.running('tracker', 'aurora')).toBeNull()
  })

  it('gives the turn back when the reading fails', async () => {
    const turns = createTurns()
    await expect(
      turns.take('tracker', 'aurora', 'Paola Verdi', async () => {
        throw new Error('the tracker is down')
      }),
    ).rejects.toThrow('the tracker is down')
    expect(turns.running('tracker', 'aurora')).toBeNull()
  })
})
