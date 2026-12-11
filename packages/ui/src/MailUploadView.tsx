import type { ProjectMailRules } from '@octo/domain'
import { useEffect, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { errorText, messages } from './messages.ts'

const text = messages.mailUpload
const RULE_ROWS = 4
/** What a mail program saves a message as. */
const MAIL_FILES = '.eml,message/rfc822'

type Props = {
  api: Required<Pick<OctoApi, 'mailRules' | 'saveMailRules' | 'uploadMail'>>
  projectId: string
  /** Who configures the project changes the rules; who works on it sends mail and reads them. */
  editable: boolean
}

const linesOf = (typed: string): string[] =>
  typed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

/**
 * The mail of a shared project sent from a page, as a mail program saves it: the server has no
 * mail archive of a computer to read. The rules of the project say which mails are of it.
 */
export function MailUploadView({ api, projectId, editable }: Props) {
  const [rules, setRules] = useState<ProjectMailRules | null>(null)
  const [keywords, setKeywords] = useState('')
  const [senders, setSenders] = useState('')
  const [keepQuoted, setKeepQuoted] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [sending, setSending] = useState(false)
  const [outcomes, setOutcomes] = useState<string[]>([])
  // The page around may pass a new object each time it is drawn: what is read depends on the function.
  const load = api.mailRules

  useEffect(() => {
    let current = true
    void load(projectId).then((result) => {
      if (!current) return
      if (!result.ok) return setError(result.code)
      setRules(result.value)
      setKeywords(result.value.keywords.join('\n'))
      setSenders(result.value.excludeSenders.join('\n'))
      setKeepQuoted(result.value.keepQuoted)
    })
    return () => {
      current = false
    }
  }, [load, projectId])

  async function save() {
    setError(null)
    setSaved(false)
    const asked = { keywords: linesOf(keywords), excludeSenders: linesOf(senders), keepQuoted }
    const result = await api.saveMailRules(projectId, asked)
    if (!result.ok) return setError(result.code)
    setRules(result.value)
    setSaved(true)
  }

  async function send(files: readonly File[]) {
    setSending(true)
    setOutcomes([])
    // One at a time: each says what became of it, in the order chosen.
    for (const file of files) {
      const result = await api.uploadMail(projectId, file)
      const said = !result.ok
        ? `${file.name}: ${errorText(result.code)}`
        : result.value.taken
          ? text.taken(file.name, result.value.subject)
          : text.notWanted(file.name, result.value.subject)
      setOutcomes((before) => [...before, said])
    }
    setSending(false)
  }

  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {error && <Failure code={error} />}
      {rules && (
        <>
          <label className="field">
            <span>{text.files}</span>
            <input
              type="file"
              aria-label={text.files}
              accept={MAIL_FILES}
              multiple
              disabled={sending}
              onChange={(event) => {
                const chosen = [...(event.target.files ?? [])]
                event.target.value = ''
                if (chosen.length > 0) void send(chosen)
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
              void save()
            }}
          >
            <h4>{text.rulesTitle}</h4>
            <p className="hint">{editable ? text.rulesIntro : text.readOnly}</p>
            <label className="field">
              <span>{text.keywords}</span>
              <textarea
                aria-label={text.keywords}
                rows={RULE_ROWS}
                readOnly={!editable}
                placeholder={text.keywordsPlaceholder}
                value={keywords}
                onChange={(event) => {
                  setSaved(false)
                  setKeywords(event.target.value)
                }}
              />
            </label>
            <label className="field">
              <span>{text.excludeSenders}</span>
              <textarea
                aria-label={text.excludeSenders}
                rows={RULE_ROWS}
                readOnly={!editable}
                value={senders}
                onChange={(event) => {
                  setSaved(false)
                  setSenders(event.target.value)
                }}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                aria-label={text.keepQuoted}
                checked={keepQuoted}
                disabled={!editable}
                onChange={(event) => {
                  setSaved(false)
                  setKeepQuoted(event.target.checked)
                }}
              />
              {text.keepQuoted}
            </label>
            {editable && (
              <div className="actions">
                <button type="submit" className="primary">
                  {text.save}
                </button>
                <span className="hint">{saved ? text.saved : ''}</span>
              </div>
            )}
          </form>
        </>
      )}
    </section>
  )
}
