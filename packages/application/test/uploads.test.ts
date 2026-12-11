import type { Extraction } from '@octo/domain'
import { describe, expect, it } from 'vitest'
import { createDocumentUpload, createMeetingUpload, type UploadedFile } from '../src/index.ts'

const REPORT = { added: 1, changed: 0, unchanged: 0 }
const AT = new Date('2026-12-11T09:30:00.000Z')

function keeper() {
  const kept: UploadedFile[] = []
  return {
    kept,
    keep: async (_projectId: string, files: readonly UploadedFile[]) => {
      kept.push(...files)
      return REPORT
    },
  }
}

const read = (warnings: Extraction['warnings'] = []): Extraction =>
  ({
    extractor: 'prova@1',
    chunks: warnings.length > 0 ? [] : [{ text: 'Il collaudo è a gennaio.', locator: { page: 1 } }],
    truncated: false,
    metadataDate: null,
    createdDate: null,
    warnings,
  }) as unknown as Extraction

describe('a document sent to a shared project from a page', () => {
  it('keeps the original and its text where the desktop app keeps them', async () => {
    const { kept, keep } = keeper()
    const upload = createDocumentUpload({
      extract: async () => read(),
      keep,
      clock: { now: () => AT },
    })

    expect(await upload('aurora', '../Offerta finale.PDF', new Uint8Array([1, 2]))).toEqual({
      name: 'Offerta finale.PDF',
      warnings: [],
    })
    expect(kept.map((file) => file.path)).toEqual([
      'documenti/Offerta finale.PDF',
      '_octo/testo/documenti/Offerta finale.PDF.md',
    ])
    expect(kept[1]?.content).toContain('Il collaudo è a gennaio.')
  })

  it('refuses a file it cannot read, and keeps nothing of it', async () => {
    const { kept, keep } = keeper()
    const upload = createDocumentUpload({
      extract: async () => read(['unsupported_format']),
      keep,
      clock: { now: () => AT },
    })
    await expect(upload('aurora', 'foto.png', new Uint8Array())).rejects.toMatchObject({
      code: 'document_invalid',
    })
    expect(kept).toEqual([])
  })
})

describe('a meeting sent to a shared project from a page', () => {
  it('is kept as the meetings of the desktop app are: a folder of the day, its report or transcript', async () => {
    const { kept, keep } = keeper()
    const upload = createMeetingUpload({ keep })

    await upload('aurora', {
      title: 'Avanzamento con il cliente',
      day: '2026-12-10',
      kind: 'transcript',
      text: 'Carla: il collaudo è confermato.',
    })
    expect(kept).toEqual([
      {
        path: '_octo/riunioni/2026-12-10_avanzamento-con-il-cliente/transcript.md',
        content: '# Avanzamento con il cliente\n\nCarla: il collaudo è confermato.\n',
      },
    ])
    await expect(
      upload('aurora', { title: ' ', day: '2026-12-10', kind: 'report', text: 'x' }),
    ).rejects.toMatchObject({ code: 'meeting_invalid' })
    await expect(
      upload('aurora', { title: 'Riunione', day: 'ieri', kind: 'report', text: 'x' }),
    ).rejects.toMatchObject({ code: 'meeting_invalid' })
  })
})
