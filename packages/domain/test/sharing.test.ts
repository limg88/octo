import { describe, expect, it } from 'vitest'
import { fromDedicatedChannel, mailChannelOf, NO_MAIL_CHANNELS, neverShared } from '../src/index.ts'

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

describe('what of a project never goes to the server', () => {
  it('is what is of the person or of the computer, whatever folder it is in', () => {
    expect(neverShared('_octo/.cronologia/2026-11.jsonl')).toBe(true)
    expect(neverShared('_octo/.stato/letture.json')).toBe(true)
    expect(neverShared('_octo/.lavori/chiedi/c-1/nota.md')).toBe(true)
    expect(neverShared('.DS_Store')).toBe(true)
    expect(neverShared('documenti/.git/config')).toBe(true)
  })

  it('is never what is of the project: its documents, its meetings, the settings of its sources', () => {
    expect(neverShared('wiki/stato.md')).toBe(false)
    expect(neverShared('_octo/riunioni/2026-11-19-avanzamento.md')).toBe(false)
    expect(neverShared('_octo/.impostazioni/sources.json')).toBe(false)
    expect(neverShared('_octo/.riservato/compensi.md')).toBe(false)
    expect(neverShared('_octo/.cronologia-vecchia/nota.md')).toBe(false)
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

  it('is never dedicated where the settings name no channel', () => {
    const fromClient = mailChannelOf(
      mail('Progetti/Aurora', 'carla@cliente.example', 'pm@example.test'),
    )
    if (!fromClient) throw new Error('not a mail')
    expect(fromDedicatedChannel(fromClient, NO_MAIL_CHANNELS)).toBe(false)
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
