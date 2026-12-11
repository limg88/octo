import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { OctoApi } from './api.ts'
import { Dialog } from './Dialog.tsx'
import { messages } from './messages.ts'
import { Waiting } from './Spinner.tsx'
import { quotedBlock, sourceBlocks } from './source-text.ts'

const text = messages.reader
const PLUGINS = [remarkGfm]

/** A source asked to be read: the file, and the sentence quoted from it when there is one. */
export type SourceAsked = {
  projectId: string
  path: string
  quote: string | null
  /** The revision to read, where the sources have revisions; absent or null: as it is now. */
  revision?: number | null
}

type Props = {
  api: Pick<OctoApi, 'readEvidence' | 'openEvidence' | 'sourceAt'>
  source: SourceAsked
  onClose: () => void
}

/**
 * A source of the project read inside Octo: the file laid out, opened on the sentence that was
 * quoted, which is marked. The original is still one click away, with the program of the system.
 */
export function SourceReader({ api, source, onClose }: Props) {
  const [content, setContent] = useState<string | null | undefined>(undefined)
  /** The revision the file is at now, when the one read is an earlier one. */
  const [newer, setNewer] = useState<number | null>(null)
  /** True when the file itself was asked for and could not be given. */
  const [noOriginal, setNoOriginal] = useState(false)
  const quoted = useRef<HTMLDivElement>(null)
  const revision = source.revision ?? null

  useEffect(() => {
    let current = true
    setContent(undefined)
    setNewer(null)
    if (revision !== null && api.sourceAt) {
      void api.sourceAt(source.projectId, source.path, revision).then((result) => {
        if (!current) return
        setContent(result.ok ? result.value.text : null)
        const now = result.ok ? result.value.current : null
        setNewer(now !== null && now > revision ? now : null)
      })
    } else {
      void api.readEvidence(source.projectId, source.path).then((result) => {
        if (current) setContent(result.ok ? result.value : null)
      })
    }
    return () => {
      current = false
    }
  }, [api, source.projectId, source.path, revision])

  /** The file itself, outside the reader: opened by the system, or saved from a browser. */
  async function original() {
    setNoOriginal(false)
    const result = await api.openEvidence(source.projectId, source.path)
    setNoOriginal(!result.ok)
  }

  const blocks = content ? sourceBlocks(content) : []
  const at = source.quote === null ? -1 : quotedBlock(blocks, source.quote)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the sentence is brought in view when the text arrives.
  useEffect(() => {
    quoted.current?.scrollIntoView?.({ block: 'center' })
  }, [content, at])

  return (
    <Dialog title={source.path} wide onClose={onClose}>
      <div className="actions">
        <button type="button" onClick={() => void original()}>
          {text.openWithSystem}
        </button>
        {content && source.quote !== null && at < 0 && (
          <span className="hint" role="status">
            {text.quoteNotFound}
          </span>
        )}
      </div>
      {noOriginal && (
        <p className="warning" role="alert">
          {text.noOriginal}
        </p>
      )}
      {newer !== null && revision !== null && (
        <p className="hint" role="status">
          {text.superseded(revision, newer)}
        </p>
      )}
      {content === undefined && <Waiting>{text.loading}</Waiting>}
      {content === null && (
        <p className="warning" role="alert">
          {text.unreadable}
        </p>
      )}
      <article className="source-reader" aria-label={text.content}>
        {blocks.map((block, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the blocks of a file never change place.
            key={index}
            ref={index === at ? quoted : undefined}
            className={index === at ? 'source-quoted' : undefined}
          >
            {block.kind === 'header' ? (
              <pre className="hint">{block.text}</pre>
            ) : (
              <Markdown remarkPlugins={PLUGINS}>{block.text}</Markdown>
            )}
          </div>
        ))}
      </article>
    </Dialog>
  )
}
