import { useEffect, useState } from 'react'
import type { ErrorCode, OctoApi, ProjectUnit } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.serverUnits
/** As the server keeps it. */
const MAX_UNIT_CHARS = 120

type Props = { api: Pick<OctoApi, 'projectUnits' | 'nameUnit'> }

/**
 * The business unit of every project of the server: who is responsible for a unit sees the
 * figures of its projects. Only the administrator of the server says them, also of projects they
 * have no role in; to anybody else the part is not there.
 */
export function ServerUnitsView({ api }: Props) {
  const [projects, setProjects] = useState<ProjectUnit[] | null>(null)

  useEffect(() => {
    let current = true
    void api.projectUnits?.().then((result) => {
      if (current && result.ok) setProjects(result.value)
    })
    return () => {
      current = false
    }
  }, [api])

  if (projects === null) return null
  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {projects.length === 0 && <p className="hint">{text.none}</p>}
      {projects.length > 0 && (
        <ul className="panel model-tasks entries">
          {projects.map((project) => (
            <li key={project.id}>
              <UnitRow api={api} project={project} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function UnitRow({ api, project }: Props & { project: ProjectUnit }) {
  const [unit, setUnit] = useState(project.unit)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [saved, setSaved] = useState(false)

  async function save() {
    setError(null)
    setSaved(false)
    const result = await api.nameUnit?.(project.id, unit)
    if (!result) return
    if (!result.ok) return setError(result.code)
    setUnit(result.value.unit)
    setSaved(true)
  }

  return (
    <form
      className="list-row"
      aria-label={project.name}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <strong className="list-row-text">{project.name}</strong>
      <input
        aria-label={text.label}
        value={unit}
        maxLength={MAX_UNIT_CHARS}
        placeholder={text.placeholder}
        onChange={(event) => {
          setSaved(false)
          setUnit(event.target.value)
        }}
      />
      <button type="submit">{text.save}</button>
      <span className="hint" role="status">
        {saved ? text.saved : ''}
      </span>
      {error && <Failure code={error} />}
    </form>
  )
}
