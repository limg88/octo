import { describe, expect, it } from 'vitest'
import {
  beforeFirstDay,
  cleanBrainySource,
  cleanGalleySource,
  fullNameAmong,
  isPlaceholderName,
  MAX_MEETING_REASON,
  MEETINGS_FOLDER,
  type MeetingReading,
  type MeetingRow,
  meetingFolderName,
  meetingMeta,
  meetingPeople,
  meetingsReadingNote,
  namedPeople,
  outsideTeam,
  parseMeetingMeta,
  placeMeeting,
  projectKeywords,
  type RecordedMeeting,
  readMeetingRow,
  romeInstant,
  withMeetingChoice,
} from '../src/index.ts'

const ID = '01A23640-0861-794F-B842-7AA2F65E261B'
const URL = 'https://brainy.example/p/kickoff'
const row = (change: Partial<MeetingRow> = {}): MeetingRow => ({
  id: ID,
  url: URL,
  title: ' Kickoff Aurora ',
  day: '2026-11-10',
  time: '10:00',
  minutes: '45',
  project: 'Aurora',
  people: 'Luca, Anna, Speaker 2, Anna',
  summary: ' Avvio del progetto. ',
  editedAt: '2026-11-10T11:00:00.000Z',
  ...change,
})

const kickoff: RecordedMeeting = {
  id: ID.toLowerCase(),
  title: 'Kickoff Aurora',
  started: '2026-11-10T09:00:00.000Z',
  timezone: 'Europe/Rome',
  durationSeconds: 2700,
  participants: ['Anna', 'Luca'],
  url: URL,
  summary: 'Avvio del progetto.',
  editedAt: '2026-11-10T11:00:00.000Z',
}

const skipOf = (reading: MeetingReading) =>
  reading.status === 'skipped' ? [reading.reason, reading.detail] : reading.status

describe('a row of the collection of meetings in Brainy', () => {
  it('is a meeting of the project whose option it carries, at the hour a clock in Italy showed', () => {
    expect(readMeetingRow(row(), 'Aurora')).toEqual({
      id: ID,
      title: 'Kickoff Aurora',
      status: 'complete',
      meeting: kickoff,
    })
  })

  it('is left out when it carries another option or none: who took part never brings it in', () => {
    expect(skipOf(readMeetingRow(row({ project: 'Borea' }), 'Aurora'))).toEqual([
      'other_project',
      'Borea',
    ])
    expect(skipOf(readMeetingRow(row({ project: '' }), 'Aurora'))).toEqual(['other_project', ''])
    // The name of the project in the title and its people at the table are not enough.
    const lookalike = row({ project: 'Colloqui', title: 'Aurora', people: 'Anna, Luca' })
    expect(skipOf(readMeetingRow(lookalike, 'Aurora', ['Anna', 'Luca']))).toEqual([
      'other_project',
      'Colloqui',
    ])
  })

  it('is left out when its day or its hour cannot be read', () => {
    expect(skipOf(readMeetingRow(row({ day: '' }), 'Aurora'))).toEqual(['no_date', '10:00'])
    expect(skipOf(readMeetingRow(row({ time: '25:00' }), 'Aurora'))).toEqual([
      'no_date',
      '2026-11-10 25:00',
    ])
  })

  it('lasts nothing when Brainy gives no duration, and starts at midnight with no hour', () => {
    const reading = readMeetingRow(row({ minutes: '', time: '' }), 'Aurora')
    expect(reading.status === 'complete' && reading.meeting.durationSeconds).toBe(0)
    expect(reading.status === 'complete' && reading.meeting.started).toBe(
      '2026-11-09T23:00:00.000Z',
    )
  })

  it('names in full who the recorder wrote in part, when one person of the team answers', () => {
    const team = ['Anna Bianchi', 'Luca Verdi', 'Luca Neri']
    const reading = readMeetingRow(row(), 'Aurora', team)
    // Two people are called Luca: that name stays as it was written.
    expect(reading.status === 'complete' && reading.meeting.participants).toEqual([
      'Anna Bianchi',
      'Luca',
    ])
  })
})

describe('the hour of a clock in Italy', () => {
  it('is an hour ahead of universal time in winter and two in summer', () => {
    expect(romeInstant('2026-01-15', '09:30')?.toISOString()).toBe('2026-01-15T08:30:00.000Z')
    expect(romeInstant('2026-07-15', '09:30')?.toISOString()).toBe('2026-07-15T07:30:00.000Z')
    expect(romeInstant('2026-07-15', '9:05')?.toISOString()).toBe('2026-07-15T07:05:00.000Z')
  })

  it('is told on the days the clocks change', () => {
    // 29 March 2026: the clocks go forward at 2:00.
    expect(romeInstant('2026-03-29', '01:30')?.toISOString()).toBe('2026-03-29T00:30:00.000Z')
    expect(romeInstant('2026-03-29', '03:30')?.toISOString()).toBe('2026-03-29T01:30:00.000Z')
    // 25 October 2026: 2:30 comes twice, the first is taken.
    expect(romeInstant('2026-10-25', '02:30')?.toISOString()).toBe('2026-10-25T00:30:00.000Z')
    expect(romeInstant('2026-10-25', '03:30')?.toISOString()).toBe('2026-10-25T02:30:00.000Z')
  })

  it('is midnight when no hour is given, and nothing when the day or the hour is not real', () => {
    expect(romeInstant('2026-11-10', null)?.toISOString()).toBe('2026-11-09T23:00:00.000Z')
    expect(romeInstant('2026-02-30', '10:00')).toBeNull()
    expect(romeInstant('10/11/2026', '10:00')).toBeNull()
    expect(romeInstant('2026-11-10', '10.00')).toBeNull()
    expect(romeInstant('2026-11-10', '10:60')).toBeNull()
  })
})

describe('the people a recorder names', () => {
  it('are told from the voices it does not know', () => {
    for (const made of [
      'Speaker 3',
      'Unknown speaker',
      'unknown',
      'Microfono 1',
      'Interlocutore 2',
    ]) {
      expect(isPlaceholderName(made)).toBe(true)
    }
    expect(isPlaceholderName('Luca')).toBe(false)
    expect(namedPeople(' Luca , Speaker 1,, Anna, Luca, Microfono 2 ')).toEqual(['Luca', 'Anna'])
    expect(namedPeople('')).toEqual([])
  })

  it('are given their full name when only one person of the team answers to it', () => {
    const team = ['Roberto Marchetti', 'Anna Bianchi', 'Anna Neri']
    expect(fullNameAmong('Roberto', team)).toBe('Roberto Marchetti')
    expect(fullNameAmong('marchetti roberto', team)).toBe('Roberto Marchetti')
    expect(fullNameAmong('Anna', team)).toBe('Anna')
    expect(fullNameAmong('Ospite', team)).toBe('Ospite')
    expect(fullNameAmong('—', team)).toBe('—')
  })
})

describe('where a project reads its meetings and its documents from', () => {
  const ids = {
    workspaceId: ' 01A153BF-3812-7BA5-B7AB-B5C4C13A183A ',
    spaceId: '01a15a2d-1a7f-7da0-8aa3-d49e3f16340f',
    collectionId: '01a23640-0861-794f-b842-7aa2f65e261b',
  }

  it('is kept trimmed, every id an id', () => {
    expect(
      cleanBrainySource({ ...ids, archiveCollectionId: ' ', project: ' Aurora ', since: ' ' }),
    ).toEqual({
      workspaceId: '01a153bf-3812-7ba5-b7ab-b5c4c13a183a',
      spaceId: ids.spaceId,
      collectionId: ids.collectionId,
      archiveCollectionId: null,
      project: 'Aurora',
      since: null,
    })
    const whole = {
      ...ids,
      archiveCollectionId: ids.spaceId,
      project: 'Aurora',
      since: '2026-11-01',
    }
    expect(cleanBrainySource(whole).archiveCollectionId).toBe(ids.spaceId)
    expect(cleanGalleySource({ collectionId: ` ${ids.collectionId} ` })).toEqual({
      collectionId: ids.collectionId,
    })
  })

  it('is refused with an id that is not one, no option or a day that is not a day', () => {
    const good = { ...ids, archiveCollectionId: null, project: 'Aurora', since: null }
    expect(() => cleanBrainySource({ ...good, collectionId: 'meetings' })).toThrow(
      'source_config_invalid',
    )
    expect(() => cleanBrainySource({ ...good, archiveCollectionId: 'x' })).toThrow(
      'source_config_invalid',
    )
    expect(() => cleanBrainySource({ ...good, project: ' ' })).toThrow('source_config_invalid')
    expect(() => cleanBrainySource({ ...good, since: 'ieri' })).toThrow()
    expect(() => cleanGalleySource({ collectionId: '' })).toThrow('source_config_invalid')
  })

  it('leaves alone what was held before the first day taken', () => {
    expect(beforeFirstDay(kickoff, null)).toBe(false)
    expect(beforeFirstDay(kickoff, '2026-11-10')).toBe(false)
    expect(beforeFirstDay(kickoff, '2026-11-11')).toBe(true)
  })
})

describe('a meeting in the memory of a project', () => {
  it('has a folder named by its day in Italy, its title and the end of its id', () => {
    expect(meetingFolderName(kickoff)).toBe('2026-11-10_kickoff-aurora_f65e261b')
    // 23:30 in universal time is already the next day in Italy.
    const late = { ...kickoff, started: '2026-11-10T23:30:00.000Z', title: '—' }
    expect(meetingFolderName(late)).toBe('2026-11-11_riunione_f65e261b')
  })

  it('gives two meetings of the same day and title, written seconds apart, two folders', () => {
    // Ids of Brainy begin with the time they were made at: these two share their first half.
    const first = { ...kickoff, id: '01a237e4-a0f0-781c-bc80-2117d11b67d8' }
    const second = { ...kickoff, id: '01a237e4-a825-7d19-9176-8931d904fa3b' }
    expect(meetingFolderName(first)).not.toBe(meetingFolderName(second))
  })

  it('is described by a file that is read back as the same meeting', () => {
    const meta = meetingMeta(kickoff, 'Aurora · riunioni', { revision: 'r7', transcriptId: 't-1' })
    expect(meta).toContain('- Durata: 45 minuti')
    expect(meta).toContain('- Partecipanti: Anna, Luca')
    expect(meta).toContain(`- Origine: Brainy, collection «Aurora · riunioni»: ${URL}`)
    expect(meta).toContain('origine: "Brainy · Aurora · riunioni"')
    expect(meta).toContain('Avvio del progetto.')
    expect(meta).toContain('- `report.md`')
    expect(meta).toContain('- `transcript.md`')
    expect(meta).not.toContain('Verbale')
    const path = `${MEETINGS_FOLDER}/2026-11-10_kickoff-aurora_01a23640/_meta.md`
    expect(parseMeetingMeta(path, meta)).toEqual({
      id: kickoff.id,
      title: 'Kickoff Aurora',
      started: kickoff.started,
      minutes: 45,
      participants: ['Anna', 'Luca'],
      folder: `${MEETINGS_FOLDER}/2026-11-10_kickoff-aurora_01a23640`,
      revision: 'r7',
      transcriptId: 't-1',
      editedAt: '2026-11-10T11:00:00.000Z',
    })
    const bare = { ...kickoff, participants: [], summary: '' }
    const alone = meetingMeta(bare, 'c', { revision: null, transcriptId: null })
    expect(alone).not.toContain('Partecipanti:')
    expect(alone).toContain('- Trascrizione: questa riunione non ne ha')
    expect(parseMeetingMeta(path, alone)).toMatchObject({
      participants: [],
      revision: null,
      transcriptId: null,
    })
  })

  it('is not read from a file that is not one of its descriptions', () => {
    expect(parseMeetingMeta('a/_meta.md', '# Appunti')).toBeNull()
    expect(parseMeetingMeta('a/_meta.md', '---\ntipo: "email"\nid: "x"\n---\n')).toBeNull()
    expect(
      parseMeetingMeta('a/_meta.md', '---\ntipo: "riunione"\nid: "x"\ndata: "boh"\n---\n'),
    ).toBeNull()
  })
})

describe('what a reading left out', () => {
  it('names every row left out with its reason', () => {
    const other = readMeetingRow(row({ project: 'Borea', title: 'SAL Borea' }), 'Aurora')
    const undated = readMeetingRow(row({ day: '', time: '', title: 'Senza data' }), 'Aurora')
    const skipped = [other, undated].filter((reading) => reading.status === 'skipped')
    const note = meetingsReadingNote('Aurora · riunioni', 'Aurora', skipped)
    expect(note).toContain('Collection letta: «Aurora · riunioni»')
    expect(note).toContain(
      '- «SAL Borea»: il suo `Project` in Brainy non è quello di questo progetto (Borea)',
    )
    expect(note).toContain('- «Senza data»: data o ora non leggibili\n')
    expect(meetingsReadingNote('c', 'Aurora', [])).toContain('Nessuna.')
  })
})

describe('the words that name a project', () => {
  it('takes as the words of a project its name and what its mail is chosen by, but no address', () => {
    expect(projectKeywords('Aurora', ['aurora ', 'ACME', '@acme.example', 'Aurora', ''])).toEqual([
      'Aurora',
      'aurora',
      'ACME',
    ])
  })
})

describe('whether a meeting is of a project', () => {
  const pm = ['Paola Verdi', 'pm@example.test']
  const rule = {
    people: meetingPeople(['Paola Verdi', 'Rossi Mario', 'Carla Bianchi', ' '], pm),
    keywords: ['Aurora', 'collaudo ordini'],
    pm,
  }
  const meeting = (title: string, participants: string[]) => ({ title, participants })

  it('is told by one of its people taking part, the PM left out, or by its name in the title', () => {
    // The PM is in every meeting: alone, they tell nothing.
    expect(rule.people).toEqual(['Rossi Mario', 'Carla Bianchi'])
    expect(
      placeMeeting(meeting('Allineamento', ['Paola Verdi <pm@example.test>']), rule, undefined),
    ).toEqual({ place: 'unknown', why: null, reason: '' })
    expect(
      placeMeeting(meeting('Allineamento', ['mario.rossi@example.test']), rule, undefined),
    ).toMatchObject({ place: 'project', why: 'person' })
    expect(placeMeeting(meeting('Aurora: stato', []), rule, undefined)).toMatchObject({
      place: 'project',
      why: 'keyword',
    })
  })

  it('is not of the project when others take part and nobody of its team, whatever its title', () => {
    const outside = meeting('Aurora: stima delle ore', ['Paola Verdi', 'Ugo Neri', 'Lea Blu'])
    expect(placeMeeting(outside, rule, undefined)).toEqual({
      place: 'other',
      why: 'outside',
      reason: '',
    })
    // Claude is not heard against who took part; the PM is.
    const claude = { place: 'project', by: 'claude', reason: 'Nomina Aurora.' } as const
    expect(placeMeeting(outside, rule, claude).why).toBe('outside')
    expect(placeMeeting(outside, rule, { ...claude, by: 'pm' }).place).toBe('project')
    // A team that names nobody, or a meeting nobody is known of, says nothing.
    expect(outsideTeam(['Ugo Neri'], [], pm)).toBe(false)
    expect(outsideTeam(['Paola Verdi'], rule.people, pm)).toBe(false)
    expect(outsideTeam(['Ugo Neri', 'Mario Rossi'], rule.people, pm)).toBe(false)
  })

  it('is as Claude said where the rule cannot tell, and as the PM says before anything else', () => {
    const doubtful = meeting('Comitato', [])
    const claude = { place: 'other', by: 'claude', reason: 'Parla del budget di Boreale.' } as const
    expect(placeMeeting(doubtful, rule, claude)).toEqual({
      place: 'other',
      why: 'claude',
      reason: 'Parla del budget di Boreale.',
    })
    // The rule comes before Claude; the PM before the rule.
    expect(placeMeeting(meeting('Aurora', []), rule, claude).why).toBe('keyword')
    const mine = { place: 'other', by: 'pm', reason: '' } as const
    expect(placeMeeting(meeting('Aurora', ['Rossi Mario']), rule, mine)).toMatchObject({
      place: 'other',
      why: 'pm',
    })
  })

  it('keeps every meeting while the project names no person to tell it by', () => {
    const bare = { people: [], keywords: ['Aurora'] }
    expect(placeMeeting(meeting('Comitato', ['Ugo Neri']), bare, undefined)).toMatchObject({
      place: 'project',
      why: 'no_people',
    })
  })

  it('keeps the words on the meetings short and not for ever', () => {
    const long = 'x'.repeat(MAX_MEETING_REASON + 50)
    const kept = withMeetingChoice({ a: { place: 'unknown', by: 'claude', reason: '' } }, 'b', {
      place: 'project',
      by: 'claude',
      reason: ` ${long}`,
    })
    expect(Object.keys(kept)).toEqual(['a', 'b'])
    expect(kept.b?.reason).toHaveLength(MAX_MEETING_REASON)
    const again = withMeetingChoice(kept, 'a', { place: 'other', by: 'pm', reason: '' })
    expect(Object.keys(again)).toEqual(['b', 'a'])
  })
})
