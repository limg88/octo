import {
  type CheckedCitation,
  citedPath,
  citedSource,
  isDocumentCitation,
  openablePath,
} from '@octo/domain'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { citationTitle, documentKindOf, provenanceOf } from './answer-text.ts'
import type { Result } from './api.ts'
import { citationStatusText, dateText, messages } from './messages.ts'
import { BusyButton } from './Spinner.tsx'

const text = messages.citation

/** Hands the original to the system; says whether it could. */
export type OpenSource = (path: string, quote?: string) => Promise<Result<null>>

type Props = {
  citations: readonly CheckedCitation[]
  /** The marker of the citation in view; null when none was chosen. */
  selected: number | null
  onSelect: (marker: number) => void
  onOpen: OpenSource
  /** Which answer the citation in view is of, where the panel stands for more than one. */
  note?: ReactNode
  /**
   * How many times the person picked a marker in the text: at each one the panel comes into
   * view when it is out of sight, as on a narrow screen where it stands below the answer.
   */
  picked?: number
}

/** The panel counts as in sight when at least this much of it is, in pixels. */
const SEEN_FROM_PX = 120
const calm = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A file that is not there, or not of the project, cannot be handed to the system. */
const CANNOT_OPEN: ReadonlySet<CheckedCitation['status']> = new Set([
  'file_not_found',
  'outside_project',
  'document_not_read',
  'passage_not_read',
])

/** Where a document read through a tool comes from: the service it opens in, or its kind. */
function documentProvenance(citation: CheckedCitation): string {
  if (citation.origin) return citation.origin.name
  const kind = isDocumentCitation(citation) ? documentKindOf(citation.document) : null
  return kind === null ? text.provenance.document : text.kinds[kind]
}

function provenanceText(path: string): string {
  const from = provenanceOf(path)
  return from.kind === 'feed' ? text.provenance.feed(from.name) : text.provenance[from.kind]
}

/**
 * The source of one citation, beside the answer that cites it: what the file is, where it comes
 * from, the sentence quoted and what the check found. The answer stays in view.
 */
export function CitationPanel({ citations, selected, onSelect, onOpen, note, picked = 0 }: Props) {
  const panel = useRef<HTMLElement>(null)
  /** What the person had the focus on when the page moved to the panel: where to go back. */
  const from = useRef<HTMLElement | null>(null)
  const [moved, setMoved] = useState(false)
  useEffect(() => {
    const here = panel.current
    if (picked === 0 || here === null) return
    const top = here.getBoundingClientRect().top
    if (top >= 0 && top < window.innerHeight - SEEN_FROM_PX) return
    const active = document.activeElement
    if (active instanceof HTMLElement && !here.contains(active)) from.current = active
    here.scrollIntoView?.({ block: 'start', behavior: calm() ? 'auto' : 'smooth' })
    setMoved(true)
  }, [picked])

  function backToAnswer() {
    setMoved(false)
    from.current?.focus()
    from.current?.scrollIntoView?.({ block: 'center' })
  }

  const [opening, setOpening] = useState(false)
  const [failed, setFailed] = useState(false)
  /** The latest opening asked: an older one that ends later says nothing here. */
  const asked = useRef(0)
  const at = citations.findIndex((citation) => citation.n === selected)
  const citation = citations[at]

  // biome-ignore lint/correctness/useExhaustiveDependencies: another source in view starts clean; what was asked for the one before is no longer told.
  useEffect(() => {
    asked.current += 1
    setOpening(false)
    setFailed(false)
  }, [selected])
  useEffect(
    () => () => {
      asked.current += 1
    },
    [],
  )

  async function open(path: string, quote: string) {
    asked.current += 1
    const mine = asked.current
    setOpening(true)
    setFailed(false)
    const result = await onOpen(path, quote)
    if (mine !== asked.current) return
    setOpening(false)
    setFailed(!result.ok)
  }

  if (citations.length === 0) {
    return (
      <aside className="panel citation-panel" aria-label={text.panel}>
        <div className="panel-head">
          <h4>{text.panel}</h4>
        </div>
        <p className="box box-warning panel-body">{text.noSources}</p>
      </aside>
    )
  }
  if (!citation) {
    return (
      <aside className="panel citation-panel" aria-label={text.panel}>
        <div className="panel-head">
          <h4>{text.panel}</h4>
        </div>
        <p className="hint panel-body">{text.none}</p>
      </aside>
    )
  }

  const verified = citation.status === 'verified'
  const { origin } = citation
  const path = citedPath(citation)
  /** What «Apri la fonte» opens: the file cited, or the one a document was read from. */
  const opens = openablePath(citation)
  // Reading the context is asked only where the source can be opened from here.
  const advice = origin
    ? text.readForAnswer(origin.name)
    : !verified
      ? text.notFoundNote
      : opens === null
        ? null
        : text.foundNote
  const others = citations
    .filter((other) => citedSource(other) === citedSource(citation) && other.n !== citation.n)
    .map((other) => `[${other.n}]`)
  const step = (by: number) => {
    const next = citations[(at + by + citations.length) % citations.length]
    if (next) onSelect(next.n)
  }

  return (
    <aside ref={panel} className="panel citation-panel" aria-label={text.panel}>
      <div className="panel-head">
        <h4>{text.panel}</h4>
        {moved && (
          <button type="button" className="quiet" onClick={backToAnswer}>
            {text.backToAnswer}
          </button>
        )}
        <span className="panel-steps">
          <button
            type="button"
            className="quiet step"
            aria-label={text.previous}
            title={text.previous}
            disabled={citations.length < 2}
            onClick={() => step(-1)}
          >
            ‹
          </button>
          <span className="mono">{messages.detail.position(at + 1, citations.length)}</span>
          <button
            type="button"
            className="quiet step"
            aria-label={text.next}
            title={text.next}
            disabled={citations.length < 2}
            onClick={() => step(1)}
          >
            ›
          </button>
        </span>
      </div>
      <div className="panel-body" aria-live="polite" aria-busy={opening || undefined}>
        {note}
        <p>
          <span className="pill pill-source">
            {path === null ? documentProvenance(citation) : provenanceText(path)} ·{' '}
            {citation.modifiedAt ? dateText(citation.modifiedAt) : text.undated}
          </span>
        </p>
        <h4 className="detail-title">
          <span className="mono">[{citation.n}]</span> {citationTitle(citation)}
        </h4>
        <blockquote className="box box-source quote">«{citation.quote}»</blockquote>
        <p>
          <span className={verified ? 'badge badge-ok' : 'badge badge-warning'}>
            {citationStatusText(citation.status, path === null)}
          </span>
        </p>
        {advice !== null && <p className="hint">{advice}</p>}
        {others.length > 0 && (
          <p className="hint">
            {(path === null ? text.sameSource : text.sameFile)(others.join(', '))}
          </p>
        )}
        <div className="title-row citation-open">
          {path !== null && (
            <details className="path-detail">
              <summary>{text.path}</summary>
              <p className="mono folder-path">{path}</p>
            </details>
          )}
          {origin ? (
            <button type="button" onClick={() => window.open(origin.url, '_blank', 'noopener')}>
              {text.openIn(origin.name)}
            </button>
          ) : opens === null ? null : (
            <BusyButton
              busy={opening}
              busyLabel={messages.wait.opening}
              disabled={CANNOT_OPEN.has(citation.status)}
              onClick={() => void open(opens, citation.quote)}
            >
              {text.open}
            </BusyButton>
          )}
        </div>
        {opening && (
          <span className="visually-hidden" role="status">
            {text.opening}
          </span>
        )}
        {failed && (
          <p className="warning" role="alert">
            {text.openFailed}{' '}
            <button
              type="button"
              className="quiet"
              onClick={() => opens !== null && void open(opens, citation.quote)}
            >
              {messages.wait.retry}
            </button>
          </p>
        )}
      </div>
    </aside>
  )
}
