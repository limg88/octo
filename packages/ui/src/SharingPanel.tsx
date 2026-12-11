import type { SharingView } from '@octo/application'
import type { Project } from '@octo/domain'
import { type FormEvent, useEffect, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.sharing

type Props = { api: OctoApi; project: Project }

/**
 * How a project of this computer stands toward the server: not shared, with what sharing it
 * asks; or shared, with the mails that wait for the PM to let them go. Shown only where a
 * project can be shared: on a computer whose organization has a server.
 */
export function SharingPanel({ api, project }: Props) {
  const [view, setView] = useState<SharingView | null>(null)
  const [codes, setCodes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setView(null)
    setError(null)
    setNote(null)
    void api.sharing?.(project.id).then((result) => {
      if (current && result.ok) setView(result.value)
    })
    return () => {
      current = false
    }
  }, [api, project.id])

  if (!api.sharing || view === null) return null

  async function share(event: FormEvent) {
    event.preventDefault()
    if (!api.shareProject) return
    setBusy(true)
    setError(null)
    const listed = codes.split(/[\s,;]+/).filter((code) => code !== '')
    const result = await api.shareProject(project.id, listed)
    setBusy(false)
    if (!result.ok) return setError(result.code)
    setView(result.value)
    setNote(text.published(result.value.published.files))
  }

  async function letGo(path: string) {
    if (!api.shareMail) return
    setError(null)
    const result = await api.shareMail(project.id, path)
    if (result.ok) setView(result.value)
    else setError(result.code)
  }

  return (
    <section className="panel sharing" aria-label={text.title}>
      <h3>{text.title}</h3>
      {view.sharedId === null ? (
        <form onSubmit={share}>
          <p className="hint">{text.notShared}</p>
          <label>
            {text.codes}
            <input
              value={codes}
              placeholder="PRJ000101"
              onChange={(event) => setCodes(event.target.value)}
            />
          </label>
          <div className="actions">
            <button type="submit" disabled={busy || codes.trim() === ''}>
              {busy ? text.sharing : text.share}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="hint">{text.shared}</p>
          {view.proposed.length > 0 && (
            <>
              <p>{text.proposed(view.proposed.length)}</p>
              <ul className="sharing-mail">
                {view.proposed.map((mail) => (
                  <li key={mail.path}>
                    <span>
                      <strong>{mail.subject}</strong>
                      <span className="hint"> {mail.from}</span>
                    </span>
                    <button type="button" className="quiet" onClick={() => void letGo(mail.path)}>
                      {text.shareMail}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {note && (
        <p className="hint" role="status">
          {note}
        </p>
      )}
      {error && <Failure code={error} />}
    </section>
  )
}
