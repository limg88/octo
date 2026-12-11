import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createEnvelopeCipher } from '../src/index.ts'

const SECRET = 'ATATT3xFfGF0-token-di-prova'

describe('the cipher of the credentials of the sources', () => {
  it('opens what it sealed, and seals the same secret differently each time', () => {
    const cipher = createEnvelopeCipher(randomBytes(32))

    const one = cipher.seal(SECRET)
    const two = cipher.seal(SECRET)

    expect(cipher.open(one)).toBe(SECRET)
    expect(cipher.open(two)).toBe(SECRET)
    expect(one).not.toBe(two)
    expect(one).not.toContain(SECRET)
    expect(Buffer.from(one).toString('base64')).not.toContain(
      Buffer.from(SECRET).toString('base64'),
    )
  })

  it('opens nothing with another main key, and nothing that was changed', () => {
    const sealed = createEnvelopeCipher(randomBytes(32)).seal(SECRET)
    expect(() => createEnvelopeCipher(randomBytes(32)).open(sealed)).toThrow()

    const cipher = createEnvelopeCipher(randomBytes(32))
    const parts = cipher.seal(SECRET).split('.')
    const last = Buffer.from(parts[6] ?? '', 'base64')
    last[0] = (last[0] ?? 0) ^ 1
    parts[6] = last.toString('base64')
    expect(() => cipher.open(parts.join('.'))).toThrow()
  })

  it('refuses a main key of the wrong length and what is not a sealed secret', () => {
    expect(() => createEnvelopeCipher(randomBytes(16))).toThrow('The main key must be 32 bytes')
    const cipher = createEnvelopeCipher(randomBytes(32))
    expect(() => cipher.open('in chiaro')).toThrow('Not a sealed secret')
    expect(() => cipher.open('2.a.b.c.d.e.f')).toThrow('Not a sealed secret')
  })
})
