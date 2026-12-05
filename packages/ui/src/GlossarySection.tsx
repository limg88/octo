import type { Glossary, GlossaryEntry, Project } from '@octo/domain'
import { useEffect, useState } from 'react'
import { type ErrorCode, type OctoApi, servedFor } from './api.ts'
import { errorText, messages } from './messages.ts'
import { blankRow, orOneRow, type Row, type RowsColumn, RowsField } from './RowsField.tsx'
import { useSavedNote } from './SavedNote.tsx'
import { BusyButton } from './Spinner.tsx'

type Props = {
  api: Pick<OctoApi, 'glossary' | 'saveGlossary' | 'proposeGlossary' | 'serves'>
  project: Project
}

const text = messages.glossary
type PairKey = keyof GlossaryEntry
const COLUMNS: RowsColumn<PairKey>[] = [
  { key: 'heard', label: text.heard },
  { key: 'right', label: text.right },
]
const rowsOf = (entries: readonly GlossaryEntry[]): Row<PairKey>[] =>
  orOneRow([...entries], COLUMNS)

/**
 * The words the transcripts of the project hear badly, each with its right form. The PM writes
 * the pairs or approves those Claude proposes; they are put right in the transcripts that enter
 * and told to who writes.
 */
export function GlossarySection({ api, project }: Props) {
  const [rows, setRows] = useState<Row<PairKey>[]>([])
  const [proposed, setProposed] = useState<GlossaryEntry[]>([])
  const [error, setError] = useState<ErrorCode | null>(null)
  const [asking, setAsking] = useState(false)
  /** Whether the PM opened or closed the glossary; null: it follows what it holds. */
  const [wanted, setWanted] = useState<boolean | null>(null)
  const savedNote = useSavedNote()

  const show = (glossary: Glossary) => {
    setRows(rowsOf(glossary.entries))
    setProposed(glossary.proposed)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new project starts from its own glossary.
  useEffect(() => {
    setError(null)
    void api.glossary(project.id).then((result) => {
      if (result.ok) show(result.value)
      else setError(result.code)
    })
  }, [api, project.id])

  /** Keeps the pairs as they are now; `left` are the proposals still to decide. */
  async function save(entries: readonly GlossaryEntry[], left: readonly GlossaryEntry[]) {
    setError(null)
    const result = await api.saveGlossary(project.id, {
      entries: [...entries],
      proposed: [...left],
    })
    if (!result.ok) return setError(result.code)
    show(result.value)
    savedNote.saved()
  }
  const typed = (): GlossaryEntry[] => rows.filter((row) => !blankRow(row))
  const without = (pair: GlossaryEntry): GlossaryEntry[] =>
    proposed.filter((other) => other.heard !== pair.heard)

  async function propose() {
    setAsking(true)
    setError(null)
    const result = await api.proposeGlossary(project.id)
    setAsking(false)
    if (!result.ok) return setError(result.code)
    show(result.value)
    // What was asked for is shown, whatever the PM did with the glossary before.
    setWanted(null)
  }

  const count = typed().length
  // With nothing in it the glossary is one row; it opens when asked, or when there is something.
  const open = wanted ?? (count > 0 || proposed.length > 0)
  return (
    <section className="panel" aria-label={text.title}>
      <div className="list-row">
        <button
          type="button"
          className="quiet glossary-title"
          aria-expanded={open}
          onClick={() => setWanted(!open)}
        >
          {text.title}
        </button>
        <span className="list-row-text hint">
          {messages.rows.count(count)} · {text.short}
        </span>
        {servedFor(api, project.id, 'proposeGlossary') && (
          <BusyButton busy={asking} busyLabel={text.asking} onClick={() => void propose()}>
            {text.propose}
          </BusyButton>
        )}
      </div>
      {error && (
        <p className="warning panel-body" role="alert">
          {errorText(error)}
        </p>
      )}
      {open && (
        <div className="panel-body">
          <p className="hint">{text.intro}</p>
          <RowsField
            label={text.title}
            columns={COLUMNS}
            rows={rows}
            onChange={setRows}
            addLabel={text.add}
            cellLabel={(column, row) => text.cell(text[column], row)}
            removeLabel={text.remove}
          />
          <div className="actions">
            <button type="button" onClick={() => void save(typed(), proposed)}>
              {text.save}
            </button>
            {savedNote.note}
          </div>
          {proposed.length > 0 && (
            <ul className="today-muted" aria-label={text.proposed}>
              {proposed.map((pair) => (
                <li key={pair.heard}>
                  <span>{text.pair(pair.heard, pair.right)}</span>
                  <button
                    type="button"
                    className="quiet"
                    aria-label={text.acceptOf(pair.heard)}
                    onClick={() => void save([...typed(), pair], without(pair))}
                  >
                    {text.accept}
                  </button>
                  <button
                    type="button"
                    className="quiet"
                    aria-label={text.dismissOf(pair.heard)}
                    onClick={() => void save(typed(), without(pair))}
                  >
                    {text.dismiss}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
