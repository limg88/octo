import type { ExportPreviewView } from '@octo/application'
import {
  type ExportMapping,
  type Project,
  type ReconciledTicket,
  TICKET_FIELDS,
  type TicketField,
} from '@octo/domain'
import { useEffect, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'

const text = messages.serverTickets
const NO_MAPPING: ExportMapping = { key: '', at: null, fields: {} }

type Props = { api: OctoApi; project: Project }

/**
 * The tickets of a shared project as the server reconciles them: where the tracker, an export
 * and a mail say different things of the same moment, and the upload of an export. An export is
 * shown before it is kept: the person says which column is what.
 */
export function ServerTicketsView({ api, project }: Props) {
  const [tickets, setTickets] = useState<ReconciledTicket[] | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [content, setContent] = useState('')
  const [columns, setColumns] = useState<string[]>([])
  const [mapping, setMapping] = useState<ExportMapping>(NO_MAPPING)
  const [preview, setPreview] = useState<ExportPreviewView | null>(null)
  const [note, setNote] = useState('')

  async function load() {
    const result = await api.tickets?.(project.id)
    if (result?.ok) setTickets(result.value)
    else if (result) setError(result.code)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new project starts from its own tickets.
  useEffect(() => {
    setTickets(null)
    setError(null)
    setContent('')
    setColumns([])
    setPreview(null)
    setNote('')
    void load()
  }, [api, project.id])

  /** The export chosen: its columns are read by the server, nothing is kept. */
  async function choose(file: File | undefined) {
    setPreview(null)
    setNote('')
    setMapping(NO_MAPPING)
    const read = file ? await file.text() : ''
    setContent(read)
    if (read === '') return setColumns([])
    const result = await api.previewTicketExport?.(project.id, read, null)
    if (!result) return
    setError(result.ok ? null : result.code)
    setColumns(result.ok ? result.value.columns : [])
  }

  async function look() {
    const result = await api.previewTicketExport?.(project.id, content, mapping)
    if (!result) return
    setError(result.ok ? null : result.code)
    setPreview(result.ok ? result.value : null)
  }

  async function take() {
    const result = await api.takeTicketExport?.(project.id, content, mapping)
    if (!result) return
    setError(result.ok ? null : result.code)
    if (!result.ok) return
    setNote(text.taken(result.value.added, result.value.rejects.length))
    setPreview(null)
    await load()
  }

  const column = (label: string, value: string, onChange: (next: string) => void) => (
    <label>
      {label}{' '}
      <select
        value={value}
        onChange={(event) => {
          setPreview(null)
          onChange(event.target.value)
        }}
      >
        <option value="">{text.noColumn}</option>
        {columns.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  const withField = (field: TicketField, name: string): ExportMapping => {
    const { [field]: _left, ...others } = mapping.fields
    return { ...mapping, fields: name === '' ? others : { ...others, [field]: name } }
  }
  const differing = (tickets ?? []).flatMap((ticket) => ticket.discrepancies)

  return (
    <section className="panel" aria-label={text.title}>
      <h3>{text.title}</h3>
      <p className="hint">{text.intro}</p>
      {error && <Failure code={error} />}
      {tickets !== null && <p className="hint">{text.count(tickets.length)}</p>}
      {tickets !== null && differing.length === 0 && <p className="hint">{text.none}</p>}
      {differing.length > 0 && (
        <div className="table-scroll">
          <table aria-label={text.discrepancies}>
            <thead>
              <tr>
                <th>{text.ticket}</th>
                <th>{text.field}</th>
                <th>{text.said}</th>
              </tr>
            </thead>
            <tbody>
              {differing.map((one) => (
                <tr key={`${one.key}/${one.field}`}>
                  <th scope="row">{one.key}</th>
                  <td>{text.fields[one.field]}</td>
                  <td>
                    {one.said
                      .map(
                        (said) =>
                          `${text.origins[said.origin]}: ${said.value ?? text.emptied}${said.at === null ? ` (${text.undated})` : ''}`,
                      )
                      .join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h4>{text.upload}</h4>
      <p className="hint">{text.uploadHint}</p>
      <label>
        {text.file}{' '}
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </label>
      {columns.length > 0 && (
        <div className="range-fields">
          {column(text.key, mapping.key, (key) => setMapping({ ...mapping, key }))}
          {column(text.at, mapping.at ?? '', (at) =>
            setMapping({ ...mapping, at: at === '' ? null : at }),
          )}
          {TICKET_FIELDS.map((field) => (
            <span key={field}>
              {column(
                text.columnOf(text.fields[field] ?? field),
                mapping.fields[field] ?? '',
                (name) => setMapping(withField(field, name)),
              )}
            </span>
          ))}
        </div>
      )}
      {columns.length > 0 && (
        <div className="actions">
          <button type="button" disabled={mapping.key === ''} onClick={() => void look()}>
            {text.preview}
          </button>
          {preview !== null && preview.events !== null && (
            <>
              <span className="hint">
                {text.previewed(preview.events, preview.tickets.length, preview.rejects.length)}
              </span>
              <button type="button" disabled={preview.events === 0} onClick={() => void take()}>
                {text.take}
              </button>
            </>
          )}
        </div>
      )}
      {note !== '' && <p className="hint">{note}</p>}
    </section>
  )
}
