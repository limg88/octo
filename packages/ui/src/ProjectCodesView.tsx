import { useEffect, useState } from 'react'
import type { ErrorCode, OctoApi, ProjectCompany } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.projectCodes
const WHEN = new Intl.DateTimeFormat('it-IT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
/** Codes are written with commas or spaces between them, as at the making of the project. */
const SEPARATORS = /[\s,;]+/

type Props = {
  api: Required<Pick<OctoApi, 'projectCompany' | 'saveProjectCodes'>>
  projectId: string
  /** The owner changes the codes, which say whose the project is; who works on it reads them. */
  editable: boolean
}

const codesText = (codes: readonly string[]): string => codes.join(', ')
const codesOf = (typed: string): string[] => typed.split(SEPARATORS).filter((code) => code !== '')
const when = (at: string | null): string => (at === null ? text.notYet : WHEN.format(new Date(at)))

/**
 * The project codes of a shared project, by which the remote reader publishes its timesheets,
 * orders and economics, and when it last did. On the desktop they are in the source «NetSuite».
 */
export function ProjectCodesView({ api, projectId, editable }: Props) {
  const [company, setCompany] = useState<ProjectCompany | null>(null)
  const [typed, setTyped] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<ErrorCode | null>(null)
  // The page around may pass a new object each time it is drawn: what is read depends on the function.
  const load = api.projectCompany

  useEffect(() => {
    let current = true
    setCompany(null)
    void load(projectId).then((result) => {
      if (!current) return
      if (!result.ok) return setError(result.code)
      setCompany(result.value)
      setTyped(codesText(result.value.codes))
    })
    return () => {
      current = false
    }
  }, [load, projectId])

  async function save() {
    setError(null)
    setSaved(false)
    const result = await api.saveProjectCodes(projectId, codesOf(typed))
    if (!result.ok) return setError(result.code)
    setTyped(codesText(result.value.codes))
    setCompany((known) => (known ? { ...known, codes: result.value.codes } : known))
    setSaved(true)
  }

  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {error && <Failure code={error} />}
      {company && (
        <>
          <form
            className="list-row"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <input
              aria-label={text.label}
              value={typed}
              readOnly={!editable}
              placeholder={text.placeholder}
              onChange={(event) => {
                setSaved(false)
                setTyped(event.target.value)
              }}
            />
            {editable && (
              <button type="submit" disabled={codesOf(typed).length === 0}>
                {text.save}
              </button>
            )}
            <span className="hint">{saved ? text.saved : ''}</span>
          </form>
          <p className="hint">
            {company.published.timesheets === null &&
            company.published.orders === null &&
            company.published.economics === null
              ? text.never
              : text.published(
                  when(company.published.timesheets),
                  when(company.published.orders),
                  when(company.published.economics),
                )}
          </p>
        </>
      )}
    </section>
  )
}
