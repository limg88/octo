import type {
  LinkedChoiceAsk,
  LinkedServiceView,
  LinkedSourcesView,
  Sorting,
  SourceChoice,
} from '@octo/application'
import type { Project } from '@octo/domain'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import type { ErrorCode, OctoApi, Result } from './api.ts'
import { Failure } from './Failure.tsx'
import { LastReading } from './LastReading.tsx'
import { messages } from './messages.ts'

const sources = messages.serverSources
const text = sources.linked

type Props = { api: OctoApi; project: Project }
type ReadNow = { service: string; written: number; unchanged: number }
type Lists = Partial<Record<LinkedChoiceAsk['kind'], SourceChoice[]>>
type Draft = {
  workspaceId: string
  archiveId: string
  option: string
  since: string
  where: 'existing' | 'new'
  spaceId: string
  collectionId: string
  title: string
  group: string
}
const EMPTY: Draft = {
  workspaceId: '',
  archiveId: '',
  option: '',
  since: '',
  where: 'existing',
  spaceId: '',
  collectionId: '',
  title: '',
  group: '',
}

/** A choice among what a service lists: an id is never typed. */
function Choice(props: {
  label: string
  value: string
  options: SourceChoice[] | undefined
  /** What to say when the list came and holds nothing. */
  none?: string
  onChange: (value: string) => void
}) {
  return (
    <>
      <label>
        {props.label}
        <select value={props.value} onChange={(event) => props.onChange(event.target.value)}>
          <option value="">{text.choose}</option>
          {(props.options ?? []).map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </label>
      {props.options?.length === 0 && <p className="hint">{props.none ?? text.noChoices}</p>}
    </>
  )
}

/**
 * Brainy and Galley for a shared project: who signed in, what the project reads from them, the
 * space of the client and the sorting of its meetings. Every id comes from a list.
 */
export function LinkedSourcesSection({ api, project }: Props) {
  const [view, setView] = useState<LinkedSourcesView | null>(null)
  const [off, setOff] = useState(false)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [reading, setReading] = useState(false)
  const [setting, setSetting] = useState<'brainy' | 'galley' | null>(null)
  const [read, setRead] = useState<ReadNow[] | null>(null)
  const [lists, setLists] = useState<Lists>({})
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [galleyId, setGalleyId] = useState('')
  const [sorting, setSorting] = useState<Sorting | null>(null)

  const load = useCallback(async () => {
    const result = await api.linkedSources?.(project.id)
    if (!result) return
    setView(result.ok ? result.value : null)
    setOff(!result.ok)
  }, [api, project.id])

  useEffect(() => {
    setError(null)
    setSetting(null)
    setSorting(null)
    void load()
  }, [load])

  /** Shows what an operation answered, or why it did not. */
  function taken<T>(result: Result<T> | undefined, keep: (value: T) => void): boolean {
    if (!result) return false
    if (result.ok) keep(result.value)
    setError(result.ok ? null : result.code)
    return result.ok
  }

  async function list(ask: LinkedChoiceAsk) {
    taken(await api.linkedChoices?.(project.id, ask), (found) =>
      setLists((known) => ({ ...known, [ask.kind]: found })),
    )
  }

  async function link(service: string) {
    const started = await api.linkService?.(project.id, service)
    if (taken(started, ({ url }) => window.open(url, '_blank', 'noopener'))) setWaiting(true)
  }

  async function readNow() {
    setReading(true)
    setRead(null)
    const before = new Map(view?.services.map(({ service, last }) => [service, last?.at]))
    taken(await api.readLinkedSources?.(project.id), (next) => {
      setView(next)
      // What this reading did: a source it did not read keeps its older reading, and is not counted.
      setRead(
        next.services.flatMap(({ service, last }) =>
          last !== null && last.error === null && last.at !== before.get(service)
            ? [{ service, written: last.written, unchanged: last.unchanged }]
            : [],
        ),
      )
    })
    setReading(false)
  }

  function open(service: 'brainy' | 'galley') {
    setSetting(service)
    setLists({})
    setDraft(EMPTY)
    setGalleyId('')
    void list(service === 'brainy' ? { kind: 'workspaces' } : { kind: 'galley' })
  }

  /** A choice that changes what the next ones list. */
  function chosen(change: Partial<Draft>, next: LinkedChoiceAsk[]) {
    setDraft((before) => ({ ...before, ...change }))
    for (const ask of next) void list(ask)
  }

  async function saveBrainy(event: FormEvent) {
    event.preventDefault()
    const since = draft.since || null
    const common = { workspaceId: draft.workspaceId, project: draft.option, since }
    const saved =
      draft.where === 'new'
        ? await api.createClientSpace?.(project.id, {
            ...common,
            archiveCollectionId: draft.archiveId,
            title: draft.title,
            group: draft.group,
          })
        : await api.saveBrainySource?.(project.id, {
            ...common,
            archiveCollectionId: draft.archiveId || null,
            spaceId: draft.spaceId,
            collectionId: draft.collectionId,
          })
    if (taken(saved, setView)) setSetting(null)
  }

  async function saveGalley(event: FormEvent) {
    event.preventDefault()
    const saved = await api.saveGalleySource?.(project.id, { collectionId: galleyId })
    if (taken(saved, setView)) setSetting(null)
  }

  const sort = async (dryRun: boolean) =>
    taken(await api.sortMeetings?.(project.id, dryRun), setSorting)

  const serviceOf = (name: string): LinkedServiceView | undefined =>
    view?.services.find(({ service }) => service === name)
  /** What the saving still waits for, by the label of its field. */
  const missing = [
    { label: text.workspace, given: draft.workspaceId !== '' },
    { label: text.archive, given: draft.where !== 'new' || draft.archiveId !== '' },
    { label: text.project, given: draft.option !== '' },
    ...(draft.where === 'new'
      ? [
          { label: text.spaceTitle, given: draft.title.trim() !== '' },
          { label: text.group, given: draft.group.trim() !== '' },
        ]
      : [
          { label: text.space, given: draft.spaceId !== '' },
          { label: text.collection, given: draft.collectionId !== '' },
        ]),
  ]
    .filter(({ given }) => !given)
    .map(({ label }) => label)
  const ready = missing.length === 0

  return (
    <div className="panel">
      <h3>{text.title}</h3>
      <p className="hint">{off ? text.off : text.hint}</p>
      {error && setting === null && <Failure code={error} />}
      {view && (
        <>
          <ul className="server-feeds">
            {view.services.map((service) => (
              <li key={service.service}>
                <div>
                  <strong>{text.names[service.service]}</strong>
                  {service.available ? (
                    <LastReading last={service.last} />
                  ) : (
                    <span className="hint"> {text.unavailable}</span>
                  )}
                  {service.holders.length > 0 && (
                    <span className="hint"> · {text.holders(service.holders)}</span>
                  )}
                  {service.mine && <span className="hint"> · {text.linkedMine}</span>}
                </div>
                {service.available && (
                  <div className="actions">
                    {service.mine ? (
                      <button
                        type="button"
                        className="quiet"
                        onClick={async () =>
                          taken(await api.unlinkService?.(project.id, service.service), setView)
                        }
                      >
                        {text.unlink}
                      </button>
                    ) : (
                      <button type="button" onClick={() => void link(service.service)}>
                        {text.link}
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {waiting && <p className="hint">{text.afterSignIn}</p>}
          <div className="actions">
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setWaiting(false)
                void load()
              }}
            >
              {text.refresh}
            </button>
            <button type="button" className="quiet" disabled={reading} onClick={readNow}>
              {reading ? text.reading : text.readNow}
            </button>
          </div>
          {read && (
            <p className="hint" role="status">
              {text.readDone(read)}
            </p>
          )}

          <h4>{text.brainy}</h4>
          <p className="hint">
            {view.brainy ? text.brainyNow(view.brainy.project, view.brainy.since) : text.brainyNone}
          </p>
          {setting === 'brainy' ? (
            <form className="source-form" onSubmit={(event) => void saveBrainy(event)}>
              <p className="hint">{text.brainyHint}</p>
              <Choice
                label={text.workspace}
                value={draft.workspaceId}
                options={lists.workspaces}
                onChange={(workspaceId) =>
                  chosen({ ...EMPTY, workspaceId, where: draft.where }, [
                    { kind: 'archives', workspaceId },
                    { kind: 'spaces', workspaceId },
                  ])
                }
              />
              <Choice
                label={text.archive}
                value={draft.archiveId}
                options={lists.archives}
                onChange={(archiveId) =>
                  chosen(
                    { archiveId, option: '' },
                    archiveId ? [{ kind: 'projects', collectionId: archiveId }] : [],
                  )
                }
              />
              <Choice
                label={text.project}
                value={draft.option}
                options={lists.projects}
                onChange={(option) => chosen({ option }, [])}
              />
              <label>
                {text.since}
                <input
                  type="date"
                  value={draft.since}
                  onChange={(event) => chosen({ since: event.target.value }, [])}
                />
              </label>
              <fieldset>
                <legend>{text.where}</legend>
                <label className="check">
                  <input
                    type="radio"
                    name="brainy-space"
                    checked={draft.where === 'existing'}
                    onChange={() => chosen({ where: 'existing' }, [])}
                  />
                  {text.existingSpace}
                </label>
                <label className="check">
                  <input
                    type="radio"
                    name="brainy-space"
                    checked={draft.where === 'new'}
                    onChange={() => chosen({ where: 'new' }, [])}
                  />
                  {text.newSpace}
                </label>
              </fieldset>
              {draft.where === 'existing' ? (
                <>
                  <Choice
                    label={text.space}
                    value={draft.spaceId}
                    options={lists.spaces}
                    none={text.noSpaces}
                    onChange={(spaceId) =>
                      chosen(
                        { spaceId, collectionId: '' },
                        spaceId ? [{ kind: 'collections', parentId: spaceId }] : [],
                      )
                    }
                  />
                  <Choice
                    label={text.collection}
                    value={draft.collectionId}
                    options={lists.collections}
                    none={text.noCollections}
                    onChange={(collectionId) => chosen({ collectionId }, [])}
                  />
                </>
              ) : (
                <>
                  <label>
                    {text.spaceTitle}
                    <input
                      value={draft.title}
                      onChange={(event) => chosen({ title: event.target.value }, [])}
                    />
                  </label>
                  <label>
                    {text.group}
                    <input
                      value={draft.group}
                      onChange={(event) => chosen({ group: event.target.value }, [])}
                    />
                  </label>
                  <p className="hint">{text.groupHint}</p>
                </>
              )}
              {!ready && <p className="hint">{text.missing(missing)}</p>}
              {error && <Failure code={error} />}
              <div className="actions">
                <button type="submit" disabled={!ready}>
                  {draft.where === 'new' ? text.createSpace : text.save}
                </button>
                <button type="button" className="quiet" onClick={() => setSetting(null)}>
                  {messages.cancel}
                </button>
              </div>
            </form>
          ) : (
            <div className="actions">
              {serviceOf('brainy')?.mine && (
                <button type="button" onClick={() => open('brainy')}>
                  {text.configure}
                </button>
              )}
              {view.brainy?.archiveCollectionId && serviceOf('brainy')?.mine && (
                <>
                  <button type="button" className="quiet" onClick={() => void sort(true)}>
                    {text.sortDry}
                  </button>
                  <button type="button" className="quiet" onClick={() => void sort(false)}>
                    {text.sortNow}
                  </button>
                </>
              )}
              {view.brainy && (
                <button
                  type="button"
                  className="quiet"
                  onClick={async () =>
                    taken(await api.saveBrainySource?.(project.id, null), setView)
                  }
                >
                  {text.stop}
                </button>
              )}
            </div>
          )}
          {view.brainy?.archiveCollectionId && <p className="hint">{text.sortHint}</p>}
          {sorting && (
            <div aria-live="polite">
              <p className="hint">
                {!sorting.archiveSeen
                  ? text.sortUnseen
                  : sorting.moved > 0
                    ? text.sortMoved(sorting.moved)
                    : text.sortFound(sorting.rows.length)}
              </p>
              <ul>
                {sorting.rows.map((row) => (
                  <li key={row.id}>
                    {row.day} · {row.title}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h4>{text.galley}</h4>
          <p className="hint">{view.galley ? text.galleyNow(view.galley.name) : text.galleyNone}</p>
          {setting === 'galley' ? (
            <form className="source-form" onSubmit={(event) => void saveGalley(event)}>
              <Choice
                label={text.galleyCollection}
                value={galleyId}
                options={lists.galley}
                onChange={setGalleyId}
              />
              {error && <Failure code={error} />}
              <div className="actions">
                <button type="submit" disabled={galleyId === ''}>
                  {text.save}
                </button>
                <button type="button" className="quiet" onClick={() => setSetting(null)}>
                  {messages.cancel}
                </button>
              </div>
            </form>
          ) : (
            <div className="actions">
              {serviceOf('galley')?.mine && (
                <button type="button" onClick={() => open('galley')}>
                  {text.configure}
                </button>
              )}
              {view.galley && (
                <button
                  type="button"
                  className="quiet"
                  onClick={async () =>
                    taken(await api.saveGalleySource?.(project.id, null), setView)
                  }
                >
                  {text.stop}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
