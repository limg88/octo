import {
  type Consultation,
  type LinkedService,
  MAX_CONSULTATIONS_PER_QUESTION,
  type QuestionRecord,
} from '@octo/domain'
import { messages } from './messages.ts'

const text = messages.consulted

/** What each tool was asked and found, as one line of the summary; null for one never asked. */
function summaryOf(tool: string, consultations: readonly Consultation[]): string | null {
  const asked = consultations.filter((made) => made.tool === tool && made.outcome !== 'refused')
  if (asked.length === 0) return null
  const found = asked.reduce((total, made) => total + made.found, 0)
  return (text.tools[tool] ?? text.otherTool(tool))(asked.length, found)
}

/**
 * Under an answer or a draft of the server: what the run asked of Brainy and Galley while it answered, and
 * which service it could not ask because who asked did not link it. Nothing for an answer that
 * came from the files alone.
 */
export function Consulted({
  record,
}: {
  record: Pick<QuestionRecord, 'consultations' | 'unlinked'>
}) {
  const consultations = record.consultations ?? []
  const unlinked: readonly LinkedService[] = record.unlinked ?? []
  if (consultations.length === 0 && unlinked.length === 0) return null
  const tools = [...new Set(consultations.map(({ tool }) => tool))]
  const summary = tools
    .map((tool) => summaryOf(tool, consultations))
    .filter((line) => line !== null)
  const failed = consultations.filter(({ outcome }) => outcome === 'failed').length
  const refused = consultations.some(({ outcome }) => outcome === 'refused')
  return (
    <div className="consulted">
      {consultations.length > 0 && (
        <details className="path-detail">
          <summary>{text.summary(summary)}</summary>
          <ul>
            {consultations.map((made, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a trace is never reordered
              <li key={index}>
                {text.toolName[made.tool] ?? made.tool}
                {made.asked !== '' && <span className="mono"> «{made.asked}»</span>} ·{' '}
                {text.outcome[made.outcome](made.found)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {failed > 0 && <p className="hint">{text.failed(failed)}</p>}
      {refused && <p className="hint">{text.refused(MAX_CONSULTATIONS_PER_QUESTION)}</p>}
      {unlinked.map((service) => (
        <p key={service} className="hint">
          {text.unlinked(messages.serverSources.linked.names[service] ?? service)}
        </p>
      ))}
    </div>
  )
}
