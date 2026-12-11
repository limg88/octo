import type { ServerFeedView } from '@octo/application'
import { type Delegation, isServerFeed, outsideDomainOf, type Project } from '@octo/domain'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { type ErrorCode, type OctoApi, type Result, servedFor } from './api.ts'
import { Failure } from './Failure.tsx'
import { FeedSection } from './FeedSection.tsx'
import { InfoTip } from './InfoTip.tsx'
import { LastReading } from './LastReading.tsx'
import { LinkedSourcesSection } from './LinkedSourcesSection.tsx'
import { messages } from './messages.ts'

const text = messages.serverSources

type Props = {
  api: OctoApi
  project: Project
  /** The address of who is signed in: a delegate of another domain is pointed out against it. */
  ownAddress?: string | undefined
}

const DELEGATE_OUTSIDE_ID = 'server-delegate-outside'

/**
 * What the server does by itself for a shared project, and who may work on it: the feeds it
 * reads (what each reads is set here, as on the desktop), the credential each person gives for
 * them, how their last reading went, and the delegations of its owners. A credential is typed
 * here once and never shown again, and is asked only for a feed the project says what to read of.
 */
export function ServerSourcesView({ api, project, ownAddress }: Props) {
  const [feeds, setFeeds] = useState<ServerFeedView[]>([])
  const [delegates, setDelegates] = useState<Delegation[]>([])
  const [error, setError] = useState<ErrorCode | null>(null)
  const [typing, setTyping] = useState<string | null>(null)
  /** The feed whose settings are open: what it reads, as the form of the desktop sets it. */
  const [setting, setSetting] = useState<string | null>(null)
  const [secret, setSecret] = useState('')
  const [account, setAccount] = useState('')
  const [address, setAddress] = useState('')
  /** The delegate the owner asked to take the delegation back from, until they confirm. */
  const [takingBack, setTakingBack] = useState<string | null>(null)
  /** False when this server reads no feed by itself. */
  const [reading, setReading] = useState(true)
  const owner = project.role === 'owner'
  const outside = outsideDomainOf(ownAddress ?? '', address)

  const settable = servedFor(api, project.id, 'saveFeed')
  const readFeeds = useCallback(async () => {
    const result = await api.serverFeeds?.(project.id)
    if (result?.ok) setFeeds(result.value)
  }, [api, project.id])

  useEffect(() => {
    let current = true
    setError(null)
    setTyping(null)
    setSetting(null)
    void api.serverFeeds?.(project.id).then((result) => {
      if (!current) return
      setFeeds(result.ok ? result.value : [])
      // A server with no key to seal credentials with reads no feed: said, not left empty.
      setReading(result.ok)
    })
    void api.delegations?.(project.id).then((result) => {
      if (current && result.ok) setDelegates(result.value)
    })
    return () => {
      current = false
    }
  }, [api, project.id])

  /** Shows what an operation answered, or why it did not. */
  function taken<T>(result: Result<T> | undefined, keep: (value: T) => void): boolean {
    if (!result) return false
    if (result.ok) keep(result.value)
    setError(result.ok ? null : result.code)
    return result.ok
  }

  async function keepCredential(event: FormEvent, feed: string) {
    event.preventDefault()
    const result = await api.keepFeedCredential?.(project.id, feed, secret, account.trim() || null)
    if (taken(result, setFeeds)) {
      setTyping(null)
      setSecret('')
      setAccount('')
    }
  }

  async function give(event: FormEvent) {
    event.preventDefault()
    if (taken(await api.delegate?.(project.id, address), setDelegates)) setAddress('')
  }

  return (
    <section className="server-sources" aria-label={messages.sourcesTab}>
      {error && <Failure code={error} />}
      <div className="panel">
        <h3>{text.feeds}</h3>
        <p className="hint">{reading ? text.feedsHint : text.feedsOff}</p>
        <ul className="server-feeds">
          {feeds.map((feed) => (
            <li key={feed.feed}>
              <div>
                <strong>{text.feedNames[feed.feed]}</strong>
                {feed.configured === false ? (
                  <span className="status"> {text.notConfigured}</span>
                ) : (
                  <LastReading last={feed.last} />
                )}
                {feed.holders.length > 0 && (
                  <span className="hint"> · {text.holders(feed.holders)}</span>
                )}
              </div>
              {typing === feed.feed ? (
                <form onSubmit={(event) => void keepCredential(event, feed.feed)}>
                  <div className="field">
                    <span className="field-head">
                      <label htmlFor={secretId(feed.feed)}>{text.secret}</label>
                      <InfoTip
                        title={messages.feedHelpTitle[feed.feed]}
                        steps={messages.feedHelp[feed.feed].steps}
                        note={messages.feedHelp[feed.feed].note}
                      />
                    </span>
                    <input
                      id={secretId(feed.feed)}
                      type="password"
                      autoComplete="off"
                      value={secret}
                      onChange={(event) => setSecret(event.target.value)}
                    />
                  </div>
                  <label>
                    {text.account}
                    <input value={account} onChange={(event) => setAccount(event.target.value)} />
                  </label>
                  <div className="actions">
                    <button type="submit" disabled={secret.trim() === ''}>
                      {text.keep}
                    </button>
                    <button type="button" className="quiet" onClick={() => setTyping(null)}>
                      {messages.cancel}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="actions">
                  {/* A credential is checked against what the feed reads: first that, then this. */}
                  {feed.configured !== false && (
                    <button type="button" onClick={() => setTyping(feed.feed)}>
                      {feed.mine ? text.renew : text.give}
                    </button>
                  )}
                  {settable && setting !== feed.feed && (
                    <button
                      type="button"
                      className={feed.configured === false ? undefined : 'quiet'}
                      onClick={() => setSetting(feed.feed)}
                    >
                      {feed.configured === false ? text.link : text.scope}
                    </button>
                  )}
                  {setting === feed.feed && (
                    <button type="button" className="quiet" onClick={() => setSetting(null)}>
                      {text.closeScope}
                    </button>
                  )}
                  {feed.mine && (
                    <button
                      type="button"
                      className="quiet"
                      onClick={async () =>
                        taken(await api.forgetFeedCredential?.(project.id, feed.feed), setFeeds)
                      }
                    >
                      {text.forget}
                    </button>
                  )}
                </div>
              )}
              {setting === feed.feed && isServerFeed(feed.feed) && (
                <div className="server-feed-settings">
                  <FeedSection
                    api={api}
                    project={project}
                    feed={feed.feed}
                    onChanged={() => void readFeeds()}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <LinkedSourcesSection api={api} project={project} />
      <div className="panel">
        <h3>{text.delegations}</h3>
        <p className="hint">{text.delegationsHint}</p>
        <ul className="server-feeds">
          {delegates.map((one) => (
            <li key={one.delegate}>
              <span>
                {one.delegate}
                <span className="hint"> · {text.givenBy(one.by.name)}</span>
              </span>
              {owner &&
                (takingBack === one.delegate ? (
                  <span className="actions" role="alert">
                    <span>{text.takeBackConfirm(one.delegate)}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        setTakingBack(null)
                        taken(
                          await api.takeBackDelegation?.(project.id, one.delegate),
                          setDelegates,
                        )
                      }}
                    >
                      {text.takeBackYes}
                    </button>
                    <button type="button" className="quiet" onClick={() => setTakingBack(null)}>
                      {messages.cancel}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => setTakingBack(one.delegate)}
                  >
                    {text.takeBack}
                  </button>
                ))}
            </li>
          ))}
        </ul>
        {delegates.length === 0 && <p className="hint">{text.noDelegations}</p>}
        {owner && (
          <form onSubmit={(event) => void give(event)}>
            <label>
              {text.delegate}
              <input
                type="email"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                aria-describedby={outside ? DELEGATE_OUTSIDE_ID : undefined}
              />
            </label>
            {outside && (
              <p id={DELEGATE_OUTSIDE_ID} className="hint" role="status">
                {text.delegateOutside(outside)}
              </p>
            )}
            <div className="actions">
              <button type="submit" disabled={address.trim() === ''}>
                {text.giveDelegation}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}

const secretId = (feed: string): string => `server-feed-secret-${feed}`
