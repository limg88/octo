import { describe, expect, it } from 'vitest'
import { fromDedicatedChannel, mailChannelOf, shareableKind } from '../src/index.ts'

const mail = (folder: string, from: string, to: string): string =>
  [
    '---',
    'oggetto: "Collaudo del modulo ordini"',
    `da: ${JSON.stringify(from)}`,
    `a: ${JSON.stringify(to)}`,
    'cc: ""',
    'data: "2026-11-18T09:12:00.000Z"',
    `cartella: ${JSON.stringify(folder)}`,
    '---',
    '',
    'Buongiorno, vi chiedo di anticipare il collaudo.',
  ].join('\n')
const RULES = {
  keywords: ['Aurora', '@cliente.example', 'pm@example.test'],
  folders: [],
  excludeSenders: [],
}

describe('what of a project may go to the server', () => {
  it('never what is of the person or of the computer, whatever folder it is in', () => {
    expect(shareableKind('_octo/.cronologia/2026-11.jsonl', null)).toBe('never')
    expect(shareableKind('_octo/.stato/letture.json', null)).toBe('never')
    expect(shareableKind('_octo/.lavori/chiedi/c-1/nota.md', null)).toBe('never')
    expect(shareableKind('.DS_Store', null)).toBe('never')
    expect(shareableKind('documenti/.git/config', null)).toBe('never')
  })

  it('always what is of the project: its documents, its meetings, its settings of the sources', () => {
    expect(shareableKind('wiki/stato.md', '_octo/posta')).toBe('yes')
    expect(shareableKind('_octo/riunioni/2026-11-19-avanzamento.md', '_octo/posta')).toBe('yes')
    expect(shareableKind('_octo/.impostazioni/sources.json', '_octo/posta')).toBe('yes')
    expect(shareableKind('_octo/.riservato/compensi.md', '_octo/posta')).toBe('yes')
  })

  it('by the rule of the mail what is in the mail folder, and only there', () => {
    expect(shareableKind('_octo/posta/2026-11/a.md', '_octo/posta')).toBe('mail')
    expect(shareableKind('_octo/posta-vecchia/a.md', '_octo/posta')).toBe('yes')
    expect(shareableKind('_octo/posta/2026-11/a.md', null)).toBe('yes')
  })
})

describe('the channel a mail came through', () => {
  it('is read from the file of the mail: where it was filed, and who it was among', () => {
    const channel = mailChannelOf(
      mail(
        'Posta in arrivo/Clienti',
        'Carla Bianchi <Carla.Bianchi@cliente.example>',
        'pm@example.test',
      ),
    )
    expect(channel).toEqual({
      folder: 'Posta in arrivo/Clienti',
      addresses: ['carla.bianchi@cliente.example', 'pm@example.test'],
      subject: 'Collaudo del modulo ordini',
      from: 'Carla Bianchi <Carla.Bianchi@cliente.example>',
    })
    expect(mailChannelOf('# Una nota\n')).toBeNull()
    expect(mailChannelOf('---\noggetto: "x"\n---\n')).toBeNull()
  })

  it('is dedicated when the mail is among an address or a domain the settings name', () => {
    const fromClient = mailChannelOf(
      mail('Posta in arrivo', 'carla@cliente.example', 'altro@x.example'),
    )
    const toMe = mailChannelOf(
      mail('Posta in arrivo', 'amico@personale.example', 'pm@example.test'),
    )
    if (!fromClient || !toMe) throw new Error('not a mail')
    expect(fromDedicatedChannel(fromClient, RULES)).toBe(true)
    expect(fromDedicatedChannel(toMe, RULES)).toBe(true)
  })

  it('is dedicated when the mail is filed in a folder the settings name, or under it', () => {
    const filed = mailChannelOf(mail('Progetti/Aurora/Collaudi', 'a@x.example', 'b@y.example'))
    if (!filed) throw new Error('not a mail')
    const rules = { ...RULES, keywords: ['Aurora'], folders: ['progetti/aurora'] }
    expect(fromDedicatedChannel(filed, rules)).toBe(true)
    expect(fromDedicatedChannel(filed, { ...rules, folders: ['Progetti/Auror'] })).toBe(false)
  })

  it('is not dedicated when only a word found the mail: it may be personal', () => {
    const personal = mailChannelOf(
      mail('Posta in arrivo', 'amico@personale.example', 'io@casa.example'),
    )
    if (!personal) throw new Error('not a mail')
    expect(fromDedicatedChannel(personal, RULES)).toBe(false)
    // A domain that only ends the same way is another domain.
    const near = mailChannelOf(mail('Posta in arrivo', 'x@noncliente.example', 'io@casa.example'))
    if (!near) throw new Error('not a mail')
    expect(fromDedicatedChannel(near, { ...RULES, keywords: ['@cliente.example'] })).toBe(false)
  })
})
