import type { Project } from '@octo/domain'
import { type ReactNode, useEffect, useState } from 'react'
import { type OctoApi, servedFor } from './api.ts'
import { GlossarySection } from './GlossarySection.tsx'
import { MailUploadView } from './MailUploadView.tsx'
import { messages } from './messages.ts'
import { ProjectCodesView } from './ProjectCodesView.tsx'
import { ProjectRulesView } from './ProjectRulesView.tsx'
import { ProjectTiersView } from './ProjectTiersView.tsx'
import { ServerEngineView } from './ServerEngineView.tsx'
import { ServerEvidenceClassView } from './ServerEvidenceClassView.tsx'
import { ServerSourcesView } from './ServerSourcesView.tsx'
import { ServerTicketsView } from './ServerTicketsView.tsx'
import { ServerUnitsView } from './ServerUnitsView.tsx'
import { TeamSection } from './TeamSection.tsx'
import { TextsUploadView } from './TextsUploadView.tsx'
import { type ItemAt, useItemAt } from './use-item-at.ts'

const text = messages.serverSettingsParts

/** The parts of the settings of a shared project, by the word that names each in an address. */
export const SERVER_SETTINGS_PARTS = [
  'fonti',
  'persone',
  'ticket',
  'evidenze',
  'regole',
  'server',
] as const
export type ServerSettingsPart = (typeof SERVER_SETTINGS_PARTS)[number]
const FIRST: ServerSettingsPart = 'fonti'
const LABELS: Readonly<Record<ServerSettingsPart, string>> = {
  fonti: text.sources,
  persone: text.people,
  ticket: text.tickets,
  evidenze: text.evidence,
  regole: text.rules,
  server: text.server,
}
/** Where the arrow keys go from a part: the one before or after it, round the row. */
const PART_STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1 }
const tabId = (part: ServerSettingsPart) => `server-settings-part-${part}`
const panelId = (part: ServerSettingsPart) => `server-settings-panel-${part}`

type Props = ItemAt & {
  api: OctoApi
  project: Project
  /** The address of who is signed in, where it is known. */
  ownAddress?: string | undefined
}

/** Who may configure the project, as the server has it: who owns it and who was delegated. */
export const configures = (project: Project): boolean =>
  project.role === 'owner' || project.role === 'delegate'

/** The parts a person is offered: what their role may see, and what this server answers. */
function partsFor(api: OctoApi, project: Project): ServerSettingsPart[] {
  const works = project.role !== 'bu_manager'
  const offered: Record<ServerSettingsPart, boolean> = {
    fonti: true,
    // The people and the glossary are of who works on the project, where the server keeps them.
    persone: works && servedFor(api, project.id, 'team'),
    ticket: works,
    // Who a file may be shown to is said by who may configure the project: owner and delegate.
    evidenze: configures(project),
    regole: works && api.projectRules !== undefined,
    server: api.engineSettings !== undefined,
  }
  return SERVER_SETTINGS_PARTS.filter((part) => offered[part])
}

/**
 * What is set for a shared project, one part at a time: what feeds it and who works on it, its
 * tickets, what may be shown to the client, its rules; and, apart, what is of the whole server.
 */
export function ServerSettings({ api, project, ownAddress, at, onAt }: Props) {
  const parts = partsFor(api, project)
  const known = (asked: string | null | undefined): ServerSettingsPart =>
    parts.find((part) => part === asked) ?? FIRST
  const [part, setPart] = useState<ServerSettingsPart>(known(at))
  /** The parts opened so far: each keeps what was typed in it while another is looked at. */
  const [opened, setOpened] = useState<readonly ServerSettingsPart[]>([part])
  // biome-ignore lint/correctness/useExhaustiveDependencies: another project starts from the part asked.
  useEffect(() => {
    setPart(known(at))
    setOpened([known(at)])
  }, [project.id])
  const open = (next: ServerSettingsPart) => {
    setPart(next)
    setOpened((seen) => (seen.includes(next) ? seen : [...seen, next]))
  }
  // The first part is the section itself: the address names a part only when it is another.
  useItemAt({ at, onAt }, part === FIRST ? null : part, (item) => open(known(item)))

  const editable = configures(project)
  const bodies: Record<ServerSettingsPart, () => ReactNode> = {
    // What is added under the sources is spaced and padded as they are.
    fonti: () => (
      <div className="server-sources">
        <ServerSourcesView api={api} project={project} ownAddress={ownAddress} />
        {api.mailRules && api.saveMailRules && api.uploadMail && (
          <MailUploadView
            api={{
              mailRules: api.mailRules,
              saveMailRules: api.saveMailRules,
              uploadMail: api.uploadMail,
            }}
            projectId={project.id}
            editable={editable}
          />
        )}
        {api.uploadDocument && api.uploadMeeting && (
          <TextsUploadView
            api={{ uploadDocument: api.uploadDocument, uploadMeeting: api.uploadMeeting }}
            projectId={project.id}
          />
        )}
        {api.projectCompany && api.saveProjectCodes && (
          <ProjectCodesView
            api={{ projectCompany: api.projectCompany, saveProjectCodes: api.saveProjectCodes }}
            projectId={project.id}
            editable={project.role === 'owner'}
          />
        )}
      </div>
    ),
    persone: () => (
      <>
        <TeamSection api={api} project={project} />
        <GlossarySection api={api} project={project} />
      </>
    ),
    ticket: () => <ServerTicketsView api={api} project={project} />,
    evidenze: () => <ServerEvidenceClassView api={api} project={project} />,
    regole: () => (
      <>
        <ProjectRulesView api={api} projectId={project.id} editable={editable} />
        {api.projectTiers && api.saveProjectTiers && (
          <ProjectTiersView
            api={{ projectTiers: api.projectTiers, saveProjectTiers: api.saveProjectTiers }}
            projectId={project.id}
            editable={editable}
          />
        )}
      </>
    ),
    server: () => (
      <>
        <p className="hint">{text.serverNote}</p>
        <ServerEngineView api={api} />
        <ServerUnitsView api={api} />
      </>
    ),
  }

  return (
    <div className="server-settings-page">
      <div className="subtabs" role="tablist" aria-label={text.title}>
        {parts.map((candidate) => (
          <button
            key={candidate}
            type="button"
            role="tab"
            id={tabId(candidate)}
            aria-controls={panelId(candidate)}
            aria-selected={part === candidate}
            tabIndex={part === candidate ? 0 : -1}
            className={part === candidate ? 'tab tab-selected' : 'tab'}
            onClick={() => open(candidate)}
            onKeyDown={(event) => {
              const step = PART_STEPS[event.key]
              if (step === undefined) return
              event.preventDefault()
              const next = parts[(parts.indexOf(candidate) + step + parts.length) % parts.length]
              if (next === undefined) return
              open(next)
              document.getElementById(tabId(next))?.focus()
            }}
          >
            {LABELS[candidate]}
          </button>
        ))}
      </div>
      {parts
        .filter((candidate) => opened.includes(candidate))
        .map((candidate) => (
          <div
            key={candidate}
            role="tabpanel"
            id={panelId(candidate)}
            aria-labelledby={tabId(candidate)}
            hidden={part !== candidate}
            className={candidate === FIRST ? undefined : 'server-settings'}
          >
            {bodies[candidate]()}
          </div>
        ))}
    </div>
  )
}
