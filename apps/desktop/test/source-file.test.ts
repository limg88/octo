import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fileToOpen } from '../src/main/source-file.ts'

describe('the file a source opens with the system', () => {
  let folder: string
  let outside: string

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'octo-source-'))
    outside = await mkdtemp(join(tmpdir(), 'octo-outside-'))
    await mkdir(join(folder, 'Documenti funzionali'), { recursive: true })
    await mkdir(join(folder, '_octo/testo/Documenti funzionali'), { recursive: true })
    await mkdir(join(folder, '_octo/testo/Spariti'), { recursive: true })
    await mkdir(join(folder, '_octo/testo/Altrove'), { recursive: true })
    await writeFile(join(folder, 'Documenti funzionali/Analisi.pdf'), '%PDF-')
    await writeFile(join(folder, '_octo/testo/Documenti funzionali/Analisi.pdf.md'), 'testo')
    await writeFile(join(folder, '_octo/testo/Spariti/Vecchio.docx.md'), 'testo')
    await writeFile(join(outside, 'Fuori.pdf'), '%PDF-')
    await symlink(outside, join(folder, 'Altrove'))
    await writeFile(join(folder, '_octo/testo/Altrove/Fuori.pdf.md'), 'testo')
    await writeFile(join(folder, 'note.md'), 'nota')
  })
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  })

  it('is the original a text was extracted from, when the project still has it', async () => {
    const file = await fileToOpen(folder, '_octo/testo/Documenti funzionali/Analisi.pdf.md')
    expect(file.endsWith(join(sep, 'Documenti funzionali', 'Analisi.pdf'))).toBe(true)
  })

  it('is the text itself when the original is gone, or lies outside the project', async () => {
    const text = (...parts: string[]) => join('_octo', 'testo', ...parts)
    const gone = await fileToOpen(folder, '_octo/testo/Spariti/Vecchio.docx.md')
    expect(gone.endsWith(text('Spariti', 'Vecchio.docx.md'))).toBe(true)
    const outsideOf = await fileToOpen(folder, '_octo/testo/Altrove/Fuori.pdf.md')
    expect(outsideOf.endsWith(text('Altrove', 'Fuori.pdf.md'))).toBe(true)
  })

  it('is the file named, for a source that is not an extracted text', async () => {
    expect((await fileToOpen(folder, 'note.md')).endsWith(join(sep, 'note.md'))).toBe(true)
  })
})
