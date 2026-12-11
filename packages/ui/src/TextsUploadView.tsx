import type { MeetingSent } from '@octo/application'
import { useState } from 'react'
import type { OctoApi } from './api.ts'
import { errorText, messages } from './messages.ts'

const text = messages.textsUpload
/** What the server reads the text of, as the desktop app does in its folder. */
const DOCUMENT_FILES = '.pdf,.docx,.docm,.pptx,.pptm,.xlsx,.xlsm'
/** A transcript or a report as Verbale and the meeting programs save them. */
const MEETING_FILES = '.md,.txt,.vtt'

type Props = {
  api: Required<Pick<OctoApi, 'uploadDocument' | 'uploadMeeting'>>
  projectId: string
}

/**
 * Documents and meetings of a shared project sent from a page, for who keeps them outside Galley
 * and Brainy: the server has no folder of a computer to read them from.
 */
export function TextsUploadView({ api, projectId }: Props) {
  const [sending, setSending] = useState(false)
  const [outcomes, setOutcomes] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [day, setDay] = useState('')
  const [kind, setKind] = useState<MeetingSent['kind']>('transcript')
  const [file, setFile] = useState<File | null>(null)
  const [meetingOutcome, setMeetingOutcome] = useState<string | null>(null)

  async function sendDocuments(files: readonly File[]) {
    setSending(true)
    setOutcomes([])
    for (const document of files) {
      const result = await api.uploadDocument(projectId, document)
      const said = result.ok
        ? text.documentTaken(document.name)
        : `${document.name}: ${errorText(result.code)}`
      setOutcomes((before) => [...before, said])
    }
    setSending(false)
  }

  async function sendMeeting() {
    if (!file) return
    setMeetingOutcome(null)
    const result = await api.uploadMeeting(projectId, { title, day, kind, text: await file.text() })
    setMeetingOutcome(result.ok ? text.meetingTaken(title.trim()) : errorText(result.code))
  }

  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      <label className="field">
        <span>{text.documents}</span>
        <input
          type="file"
          aria-label={text.documents}
          accept={DOCUMENT_FILES}
          multiple
          disabled={sending}
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])]
            event.target.value = ''
            if (chosen.length > 0) void sendDocuments(chosen)
          }}
        />
      </label>
      {outcomes.length > 0 && (
        <ul className="hint" aria-live="polite">
          {outcomes.map((outcome) => (
            <li key={outcome}>{outcome}</li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void sendMeeting()
        }}
      >
        <h4>{text.meetingTitleHead}</h4>
        <label className="field">
          <span>{text.meetingTitle}</span>
          <input
            aria-label={text.meetingTitle}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{text.meetingDay}</span>
          <input
            type="date"
            aria-label={text.meetingDay}
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{text.meetingKind}</span>
          <select
            aria-label={text.meetingKind}
            value={kind}
            onChange={(event) => setKind(event.target.value as MeetingSent['kind'])}
          >
            <option value="transcript">{text.transcript}</option>
            <option value="report">{text.report}</option>
          </select>
        </label>
        <label className="field">
          <span>{text.meetingFile}</span>
          <input
            type="file"
            aria-label={text.meetingFile}
            accept={MEETING_FILES}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <div className="actions">
          <button
            type="submit"
            className="primary"
            disabled={file === null || title.trim() === '' || day === ''}
          >
            {text.meetingSend}
          </button>
          {meetingOutcome && (
            <span className="hint" aria-live="polite">
              {meetingOutcome}
            </span>
          )}
        </div>
      </form>
    </section>
  )
}
