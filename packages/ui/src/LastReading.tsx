import { messages } from './messages.ts'

type Last = Parameters<typeof messages.serverSources.outcome>[0]

/** How the last reading of a source went; one never read is a state, said as the states are. */
export function LastReading({ last }: { last: Last }) {
  const text = messages.serverSources.outcome(last)
  return last === null ? (
    <span className="status">{text}</span>
  ) : (
    <span className="hint"> {text}</span>
  )
}
