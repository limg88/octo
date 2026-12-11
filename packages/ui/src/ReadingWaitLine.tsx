import { useEffect, useState } from 'react'
import type { OctoApi, ReadingWait } from './api.ts'
import { messages } from './messages.ts'

type Props = {
  api: Pick<OctoApi, 'onReadingState'>
  projectId: string
}

/**
 * Where the reading this page asked of the server is: in line for a worker, or being made. The
 * button that asked stays busy meanwhile; this says why it takes long. Nothing where no server
 * reads, and nothing once the reading is over.
 */
export function ReadingWaitLine({ api, projectId }: Props) {
  const [wait, setWait] = useState<{ projectId: string; state: ReadingWait } | null>(null)
  useEffect(
    () =>
      api.onReadingState?.((of, state) =>
        setWait(state === null ? null : { projectId: of, state }),
      ),
    [api],
  )
  if (wait?.projectId !== projectId) return null
  const text = messages.readingWait
  return (
    <p className="hint reading-wait" role="status">
      {wait.state.status === 'queued' ? text.queued(wait.state.by) : text.running(wait.state.by)}
    </p>
  )
}
