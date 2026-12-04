import type { Project, StoredMeeting } from '@octo/domain'
import { useCallback, useEffect, useState } from 'react'
import type { OctoApi } from './api.ts'
import { dateTimeText, messages } from './messages.ts'

type Props = {
  api: Pick<OctoApi, 'importedMeetings' | 'onSourcesChanged'>
  project: Project
}

/**
 * The meetings the project holds. Whose a meeting is, is said in Brainy: one that is here by
 * mistake leaves at the next reading, once its `Project` is put right there.
 */
export function MeetingsHeld({ api, project }: Props) {
  const text = messages.meetingsHeld
  const [meetings, setMeetings] = useState<StoredMeeting[]>([])

  const reload = useCallback(async () => {
    const held = await api.importedMeetings(project.id)
    if (held.ok) setMeetings(held.value)
  }, [api, project.id])

  useEffect(() => {
    setMeetings([])
    void reload()
    return api.onSourcesChanged((projectId) => {
      if (projectId === project.id) void reload()
    })
  }, [api, project.id, reload])

  if (meetings.length === 0) return null
  return (
    <section aria-label={text.title}>
      <h4>{text.title}</h4>
      <p className="hint">{text.intro}</p>
      <ul className="held-meetings">
        {meetings.map((meeting) => (
          <li key={meeting.id}>
            <span>
              «{meeting.title}» <span className="hint">{dateTimeText(meeting.started)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
