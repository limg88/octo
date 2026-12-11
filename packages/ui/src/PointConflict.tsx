import type { HistoryEntry, OpenPoint } from '@octo/domain'
import type { PointConflict as Conflict } from './api.ts'
import { Dialog } from './Dialog.tsx'
import { messages } from './messages.ts'
import { dayText } from './today-text.ts'

const text = messages.today.points.conflict
const WHEN = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' })

type Props = {
  /** The two versions to choose between; null once chosen, when only the history is shown. */
  conflict: Conflict | null
  /** Every version the point had and who chose between two; null until it is asked. */
  history: readonly HistoryEntry<OpenPoint>[] | null
  onKeep: (keep: 'mine' | 'theirs') => void
  onClose: () => void
}

/** A point as the person compares it: the fields a change can touch, one under the other. */
function Version({ label, point }: { label: string; point: OpenPoint }) {
  return (
    <section className="panel" aria-label={label}>
      <h4 className="panel-head">{label}</h4>
      <dl className="panel-body facts">
        <dt>{text.fields.title}</dt>
        <dd>{point.title}</dd>
        <dt>{text.fields.owner}</dt>
        <dd>{point.owner || text.noOwner}</dd>
        <dt>{text.fields.due}</dt>
        <dd>{point.due ? dayText(point.due) : text.noDue}</dd>
        <dt>{text.fields.state}</dt>
        <dd>{text.states[point.state]}</dd>
      </dl>
    </section>
  )
}

/**
 * Two people changed the same open point of a shared project. Nothing was written for who came
 * second: they see both versions and choose which one stays. Then the history of the point says
 * who chose what.
 */
export function PointConflict({ conflict, history, onKeep, onClose }: Props) {
  if (conflict === null) {
    return (
      <Dialog title={text.history} onClose={onClose}>
        <ol className="entries">
          {(history ?? []).map((entry) => (
            <li key={`${entry.version}/${entry.at}/${entry.how}`}>
              <strong>
                {entry.how === 'written'
                  ? text.how.written(entry.author.name)
                  : text.how[entry.how](entry.author.name, entry.over?.name ?? '')}
              </strong>
              <span className="hint"> · {WHEN.format(new Date(entry.at))}</span>
              <div>{entry.value.title}</div>
            </li>
          ))}
        </ol>
        <div className="actions">
          <button type="button" className="primary" onClick={onClose}>
            {text.close}
          </button>
        </div>
      </Dialog>
    )
  }
  const other = conflict.theirs.author.name
  return (
    <Dialog title={text.title} onClose={onClose} wide>
      <p>{text.intro(other)}</p>
      <div className="split">
        <Version label={text.mine} point={conflict.mine} />
        <Version label={text.theirs(other)} point={conflict.theirs.value} />
      </div>
      <div className="actions">
        <button type="button" className="primary" onClick={() => onKeep('mine')}>
          {text.keepMine}
        </button>
        <button type="button" onClick={() => onKeep('theirs')}>
          {text.keepTheirs(other)}
        </button>
      </div>
    </Dialog>
  )
}
