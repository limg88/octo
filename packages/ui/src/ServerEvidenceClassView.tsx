import {
  EVIDENCE_CLASSES,
  type EvidenceClass,
  type Project,
  type RegisteredEvidence,
} from '@octo/domain'
import { useEffect, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.serverEvidence
/** Files listed at a time: more are found by narrowing the search. */
const SHOWN = 30

type Props = { api: OctoApi; project: Project }

/**
 * Who each file of a shared project may be shown to, said by who owns the project: a
 * deliverable for the client is written only from what is marked for the client here.
 */
export function ServerEvidenceClassView({ api, project }: Props) {
  const [files, setFiles] = useState<RegisteredEvidence[]>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState<ErrorCode | null>(null)

  useEffect(() => {
    let current = true
    setFiles([])
    setError(null)
    void api.evidenceClasses?.(project.id).then((result) => {
      if (!current) return
      if (result.ok) setFiles(result.value)
      else setError(result.code)
    })
    return () => {
      current = false
    }
  }, [api, project.id])

  async function say(path: string, as: EvidenceClass) {
    const result = await api.classifyEvidence?.(project.id, path, as)
    if (!result) return
    setError(result.ok ? null : result.code)
    if (result.ok) {
      setFiles((all) => all.map((file) => (file.path === path ? { ...file, class: as } : file)))
    }
  }

  const wanted = search.trim().toLowerCase()
  const found = files.filter((file) => file.path.toLowerCase().includes(wanted))
  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {error && <Failure code={error} />}
      <label>
        {text.search}{' '}
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {found.length === 0 && <p className="hint">{text.none}</p>}
      <ul className="today-point-list">
        {found.slice(0, SHOWN).map((file) => (
          <li key={file.path} className="list-row">
            <span className="list-row-text">{file.path}</span>
            <select
              aria-label={text.classOf(file.path)}
              value={file.class ?? EVIDENCE_CLASSES[0]}
              onChange={(event) => void say(file.path, event.target.value as EvidenceClass)}
            >
              {EVIDENCE_CLASSES.map((name) => (
                <option key={name} value={name}>
                  {text.classes[name]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {found.length > SHOWN && <p className="hint">{text.more(found.length - SHOWN)}</p>}
    </section>
  )
}
