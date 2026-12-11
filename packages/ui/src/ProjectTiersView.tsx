import { MODEL_TASKS, MODEL_TIERS, type ModelTier, type ProjectTiers } from '@octo/domain'
import { useEffect, useId, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { errorText, messages } from './messages.ts'

type Props = {
  api: Required<Pick<OctoApi, 'projectTiers' | 'saveProjectTiers'>>
  projectId: string
  /** Who configures the project chooses; who only works on it sees what was chosen. */
  editable: boolean
}

const text = messages.projectTiers
const SERVER_OPTION = ''
const NONE: ProjectTiers = { ask: null, write: null, review: null }

const tierOf = (value: string): ModelTier | null =>
  MODEL_TIERS.find((tier) => tier === value) ?? null

/** Which of the models of the server answers, writes and reads again in this project. */
export function ProjectTiersView({ api, projectId, editable }: Props) {
  const [tiers, setTiers] = useState<ProjectTiers>(NONE)
  const [loaded, setLoaded] = useState(false)
  const [saved, setSaved] = useState(false)
  /** What was read or saved last: anything else is a change still to save. */
  const [kept, setKept] = useState('')
  const formId = useId()
  const [error, setError] = useState<ErrorCode | null>(null)

  // The page around may pass a new object each time it is drawn: what is read depends on the function.
  const load = api.projectTiers
  useEffect(() => {
    setLoaded(false)
    setSaved(false)
    setError(null)
    void load(projectId).then((result) => {
      if (!result.ok) return setError(result.code)
      setTiers(result.value)
      setKept(JSON.stringify(result.value))
      setLoaded(true)
    })
  }, [load, projectId])

  async function save() {
    setError(null)
    setSaved(false)
    const result = await api.saveProjectTiers(projectId, tiers)
    if (!result.ok) return setError(result.code)
    setTiers(result.value)
    setKept(JSON.stringify(result.value))
    setSaved(true)
  }

  const clean = JSON.stringify(tiers) === kept
  return (
    <section className="source" aria-label={text.title}>
      <div className="title-row">
        <div>
          <h3>{text.title}</h3>
          <p className="hint">{text.intro}</p>
        </div>
        {loaded && editable && (
          <div className="actions">
            <span className="hint">{saved ? text.saved : clean ? text.nothingToSave : ''}</span>
            <button type="submit" form={formId} className="primary">
              {text.save}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className="warning" role="alert">
          {errorText(error)}
        </p>
      )}
      {loaded && (
        <form
          id={formId}
          className="panel model-tasks"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {MODEL_TASKS.map((task) => (
            <label key={task} className="list-row">
              <strong className="list-row-text">{text.task[task]}</strong>
              <select
                value={tiers[task] ?? SERVER_OPTION}
                disabled={!editable}
                onChange={(event) => {
                  const tier = tierOf(event.target.value)
                  setSaved(false)
                  setTiers((current) => ({ ...current, [task]: tier }))
                }}
              >
                <option value={SERVER_OPTION}>{text.byServer}</option>
                {MODEL_TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {text.tier[tier]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </form>
      )}
    </section>
  )
}
