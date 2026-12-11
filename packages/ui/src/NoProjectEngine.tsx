import { type ReactNode, useEffect, useState } from 'react'
import type { OctoApi } from './api.ts'
import { messages } from './messages.ts'
import { ServerEngineView } from './ServerEngineView.tsx'
import { ServerUnitsView } from './ServerUnitsView.tsx'

type Props = {
  api: Pick<OctoApi, 'engineSettings' | 'saveEngineSettings' | 'projectUnits' | 'nameUnit'>
  /** What says there is no project: shown until the model of the server is opened. */
  children: (link: ReactNode) => ReactNode
}

/**
 * The way to the model of the server for who manages it and has no project: its page is a part
 * of the settings of a project, which they cannot reach. Nobody else is offered it.
 */
export function NoProjectEngine({ api, children }: Props) {
  const [manages, setManages] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let current = true
    setManages(false)
    void api.engineSettings?.().then((result) => {
      if (current) setManages(result.ok && result.value.editable)
    })
    return () => {
      current = false
    }
  }, [api])

  if (open) {
    return (
      <div className="server-settings-page">
        <div className="server-settings">
          <p className="hint">{messages.serverSettingsParts.serverNote}</p>
          <ServerEngineView api={api} />
          <ServerUnitsView api={api} />
        </div>
      </div>
    )
  }
  return children(
    manages && (
      <>
        <p>{messages.noProjectEngineHint}</p>
        <div className="actions">
          <button type="button" onClick={() => setOpen(true)}>
            {messages.noProjectEngine}
          </button>
        </div>
      </>
    ),
  )
}
