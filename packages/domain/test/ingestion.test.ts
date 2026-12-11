import { describe, expect, it } from 'vitest'
import { changesOf, evidencePathOf, isSha256, missingParts } from '../src/index.ts'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)
const part = (path: string, sha256: string) => ({ path, sha256, size: 1 })

describe('a path of a part', () => {
  it('is taken when it names a file inside the folder', () => {
    expect(evidencePathOf('_octo/posta/2026-11/una mail.md')).toBe(
      '_octo/posta/2026-11/una mail.md',
    )
    expect(evidencePathOf('stato.md')).toBe('stato.md')
  })

  it.each([
    '',
    '/etc/passwd',
    '../fuori.md',
    'a/../../fuori.md',
    'a//b.md',
    'a/./b.md',
    'a/',
    'a\\b.md',
    'a\0b.md',
    'x'.repeat(1025),
  ])('is refused when it could leave the folder or names no file: %j', (path) => {
    expect(evidencePathOf(path)).toBeNull()
  })

  it('tells a SHA-256 from anything else', () => {
    expect(isSha256(A)).toBe(true)
    expect(isSha256(A.toUpperCase())).toBe(false)
    expect(isSha256('abc')).toBe(false)
  })
})

describe('what an acquisition does to the register', () => {
  const current = [
    { id: 'e-1', revision: 2, ...part('stato.md', A) },
    { id: 'e-2', revision: 1, ...part('rischi.md', A) },
  ]

  it('adds what is new, revises what changed, leaves what is equal and what it does not name', () => {
    const ids = ['e-3']
    const { changes, outcome } = changesOf(
      current,
      [part('stato.md', B), part('rischi.md', A), part('nuovo.md', B)],
      () => ids.shift() ?? 'nessuno',
    )

    expect(outcome).toEqual({ added: 1, changed: 1, unchanged: 1 })
    expect(changes).toEqual([
      { id: 'e-1', revision: 3, isNew: false, ...part('stato.md', B) },
      { id: 'e-3', revision: 1, isNew: true, ...part('nuovo.md', B) },
    ])
  })

  it('does nothing when everything is as it was', () => {
    expect(changesOf(current, [part('stato.md', A)], () => 'mai')).toEqual({
      changes: [],
      outcome: { added: 0, changed: 0, unchanged: 1 },
    })
  })

  it('names the parts announced that did not arrive, or arrived with another content', () => {
    const received = [part('a.md', A), part('b.md', B)]

    expect(missingParts([part('a.md', A), part('b.md', A), part('c.md', A)], received)).toEqual([
      'b.md',
      'c.md',
    ])
    expect(missingParts([part('a.md', A)], received)).toEqual([])
  })
})
