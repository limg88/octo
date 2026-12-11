import { useEffect, useId, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.projectRules
/** As the server keeps them: longer rules would not fit the prompt of a run. */
const MAX_RULES_CHARS = 60_000
const RULES_ROWS = 8

type Props = {
  api: Pick<OctoApi, 'projectRules' | 'saveProjectRules'>
  projectId: string
  /** Who configures the project changes them; who works on it reads them. */
  editable: boolean
}

/**
 * The rules of a shared project: what the PM wants every answer and every deliverable of the
 * server to respect, in the prompt of each run. On the desktop they are the CLAUDE.md of the folder.
 */
export function ProjectRulesView({ api, projectId, editable }: Props) {
  const [rules, setRules] = useState<string | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let current = true
    void api.projectRules?.(projectId).then((result) => {
      if (!current) return
      if (result.ok) setRules(result.value.rules)
      else setError(result.code)
    })
    return () => {
      current = false
    }
  }, [api, projectId])

  async function save() {
    if (rules === null) return
    setError(null)
    setSaved(false)
    const result = await api.saveProjectRules?.(projectId, rules)
    if (!result) return
    if (!result.ok) return setError(result.code)
    setRules(result.value.rules)
    setSaved(true)
  }

  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {error && <Failure code={error} />}
      {!editable && <p className="hint">{text.readOnly}</p>}
      {rules !== null && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <textarea
            aria-label={text.title}
            rows={RULES_ROWS}
            maxLength={MAX_RULES_CHARS}
            readOnly={!editable}
            placeholder={text.placeholder}
            value={rules}
            onChange={(event) => {
              setSaved(false)
              setRules(event.target.value)
            }}
          />
          {/* The command stays under what it saves, not across the panel from it. */}
          {editable && (
            <div className="actions">
              <button type="submit" className="primary">
                {text.save}
              </button>
              <span className="hint" role="status">
                {saved ? text.saved : ''}
              </span>
            </div>
          )}
        </form>
      )}
    </section>
  )
}
