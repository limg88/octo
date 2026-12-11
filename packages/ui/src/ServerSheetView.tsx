import type { Project, ProjectIndicators } from '@octo/domain'
import { useEffect, useState } from 'react'
import type { ErrorCode, OctoApi } from './api.ts'
import { Failure } from './Failure.tsx'
import { messages } from './messages.ts'
import { Waiting } from './Spinner.tsx'

const text = messages.serverSheet
const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })
const share = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 0 })
const amount = (value: number | null): string =>
  value === null ? text.unknown : euro.format(value)

type Props = { api: OctoApi; project: Project }

/**
 * The sheet of a shared project: what the company system last said of its project codes, with
 * the sums and the ratios the code computes. It is all who is responsible for a unit sees.
 */
export function ServerSheetView({ api, project }: Props) {
  const [figures, setFigures] = useState<ProjectIndicators | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)

  useEffect(() => {
    let current = true
    setFigures(null)
    setError(null)
    void api.projectIndicators?.(project.id).then((result) => {
      if (!current) return
      if (result.ok) setFigures(result.value)
      else setError(result.code)
    })
    return () => {
      current = false
    }
  }, [api, project.id])

  if (error) return <Failure code={error} />
  if (figures === null) return <Waiting>{text.loading}</Waiting>
  if (figures.period === null) return <p className="hint">{text.nothing}</p>
  const rows = [
    ...figures.codes.map((code) => ({ ...code, label: `${code.code} · ${code.name}` })),
    ...(figures.codes.length > 1 ? [{ ...figures.total, label: text.total }] : []),
  ]
  return (
    <section className="panel server-sheet" aria-label={messages.sheetTab}>
      <p className="hint">{text.asOf(figures.period)}</p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{text.code}</th>
              <th>{text.ordered}</th>
              <th>{text.invoiced}</th>
              <th>{text.toInvoice}</th>
              <th>{text.recognized}</th>
              <th>{text.recognizedShare}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{amount(row.ordered)}</td>
                <td>{amount(row.invoiced)}</td>
                <td>{amount(row.toInvoice)}</td>
                <td>{amount(row.recognized)}</td>
                <td>
                  {row.recognizedShare === null ? text.unknown : share.format(row.recognizedShare)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">{text.computed}</p>
    </section>
  )
}
