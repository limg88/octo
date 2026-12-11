import type { MeetingsSourceView } from '@octo/application'
import type { Project } from '@octo/domain'
import { useCallback, useEffect, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Elsewhere } from './Elsewhere.tsx'
import { MeetingsHeld } from './MeetingsHeld.tsx'
import { dateTimeText, errorText, messages } from './messages.ts'
import { SourceHeader } from './SourceHeader.tsx'

type Props = {
  api: OctoApi
  project: Project
  open: boolean
  onToggle: () => void
}

/**
 * The meetings of the project, as its folder holds them. They are read from Brainy by the
 * server: here is when that last happened, and which meetings the project has.
 */
export function MeetingsSection({ api, project, open, onToggle }: Props) {
  const [view, setView] = useState<MeetingsSourceView | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)

  const reload = useCallback(async () => {
    const result = await api.meetingsSource(project.id)
    if (!result.ok) return setError(result.code)
    setView(result.value)
  }, [api, project.id])

  useEffect(() => {
    setView(null)
    setError(null)
    void reload()
    return api.onSourcesChanged((projectId) => {
      if (projectId === project.id) void reload()
    })
  }, [api, project.id, reload])

  if (!view) {
    return (
      <section className="sources">
        {error && (
          <p className="warning" role="alert">
            {errorText(error)}
          </p>
        )}
      </section>
    )
  }
  const linked = view.config !== null
  const run = view.state.lastRun

  return (
    <section className="sources" aria-label={messages.meetingsTitle}>
      <SourceHeader
        title={messages.meetingsTitle}
        linked={linked}
        open={open}
        onToggle={onToggle}
        status={
          <>
            {!linked ? (
              <p className="badge">{messages.meetingsNotConfigured}</p>
            ) : !run ? (
              <p className="badge badge-warning">{messages.meetingsNever}</p>
            ) : run.error ? (
              <p className="warning" role="alert">
                {errorText(run.error)}
              </p>
            ) : (
              <p className="badge badge-ok">
                {messages.meetingsLastRun(dateTimeText(run.at), run.written, run.unchanged)}
              </p>
            )}
            <Elsewhere readBy={view.readBy} readingBy={view.readingBy} />
          </>
        }
      />
      {error && (
        <p className="warning" role="alert">
          {errorText(error)}
        </p>
      )}
      {open && <p className="hint">{messages.meetingsIntro}</p>}
      {open && <p className="hint">{messages.meetingsTarget(view.targetFolder)}</p>}
      {open && <MeetingsHeld api={api} project={project} />}
    </section>
  )
}
