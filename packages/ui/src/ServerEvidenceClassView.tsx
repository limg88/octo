import {
  type ClassifiedFile,
  EVIDENCE_CLASSES,
  type EvidenceClass,
  type Project,
} from '@octo/domain'
import { useEffect, useState } from 'react'
import { provenanceOf } from './answer-text.ts'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.serverEvidence
/** Files listed at a time: more are found by narrowing the search. */
const SHOWN = 30

type Props = { api: OctoApi; project: Project }

/** Where a file comes from, in a word: the mail, a tracker, the documents. */
function provenanceName(path: string): string {
  const from = provenanceOf(path)
  const words = messages.citation.provenance
  return from.kind === 'feed' ? words.feed(from.name) : words[from.kind]
}

/**
 * Who each file of a shared project may be shown to, said by who owns the project: a
 * deliverable for the client is written only from what is marked for the client here.
 */
export function ServerEvidenceClassView({ api, project }: Props) {
  const [files, setFiles] = useState<ClassifiedFile[]>([])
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
  const found = files.filter((file) =>
    `${file.title ?? ''}\n${file.path}`.toLowerCase().includes(wanted),
  )
  const shown = found.slice(0, SHOWN)
  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {error && <Failure code={error} />}
      <label className="evidence-search">
        {text.search}
        <input
          type="search"
          value={search}
          placeholder={text.searchHint}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {/* How many there are is said before the list, not after thirty rows of it. */}
      <p className="hint" role="status">
        {found.length === 0
          ? text.none
          : found.length > SHOWN
            ? `${text.count(found.length, files.length)} · ${text.shown(SHOWN)}`
            : text.count(found.length, files.length)}
      </p>
      <ul className="today-point-list">
        {shown.map((file) => {
          const name = file.title ?? file.path
          return (
            <li key={file.path} className="list-row evidence-row">
              <span className="list-row-text">
                <span className="evidence-name">{name}</span>
                {file.title !== undefined && (
                  <span className="hint evidence-from" title={file.path}>
                    {provenanceName(file.path)} · {file.path}
                  </span>
                )}
              </span>
              <select
                aria-label={text.classOf(name)}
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
          )
        })}
      </ul>
    </section>
  )
}
