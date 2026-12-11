import type { Project } from '@octo/domain'
import { useState } from 'react'
import type { ErrorCode } from './api.ts'
import { Dialog } from './Dialog.tsx'
import { messages } from './messages.ts'

type AddProps = {
  error: ErrorCode | null
  onClose: () => void
  onAddFolder: () => void
  onCreate: (name: string) => void
}

/** The two ways into Octo: a folder that exists, or a new one made by Octo. */
export function AddProjectDialog({ error, onClose, onAddFolder, onCreate }: AddProps) {
  const [name, setName] = useState('')
  const text = messages.addDialog
  return (
    <Dialog title={text.title} error={error} onClose={onClose}>
      <section className="dialog-choice" aria-label={text.existingTitle}>
        <h3>{text.existingTitle}</h3>
        <p className="hint">{text.existingHint}</p>
        <div className="actions">
          <button type="button" className="primary" onClick={onAddFolder}>
            {text.existingChoose}
          </button>
        </div>
      </section>
      <form
        className="dialog-choice"
        aria-label={text.newTitle}
        onSubmit={(event) => {
          event.preventDefault()
          onCreate(name)
        }}
      >
        <h3>{text.newTitle}</h3>
        <p className="hint">{messages.newProjectHint}</p>
        <label className="field">
          {messages.newProjectName}
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="actions">
          <button type="submit" disabled={name.trim() === ''}>
            {messages.newProjectCreate}
          </button>
        </div>
      </form>
      <footer className="dialog-footer">
        <button type="button" onClick={onClose}>
          {messages.cancel}
        </button>
      </footer>
    </Dialog>
  )
}

type NewSharedProps = {
  error: ErrorCode | null
  onClose: () => void
  onCreate: (name: string, codes: string[], archive: File | null) => void
}

/** The codes typed in one field, as a list: separated by commas or spaces, none empty. */
const codesOf = (typed: string): string[] =>
  typed
    .split(/[,\s]+/)
    .map((code) => code.trim())
    .filter((code) => code !== '')

/**
 * A project made on the server from a page: its name, the codes of the company system it is
 * worked under, and, for who brings one from a computer, the zip of its folder.
 */
export function NewSharedProjectDialog({ error, onClose, onCreate }: NewSharedProps) {
  const [name, setName] = useState('')
  const [codes, setCodes] = useState('')
  const [archive, setArchive] = useState<File | null>(null)
  const text = messages.newSharedProject
  // The server asks at least one code: without it nobody could ever be its owner.
  const ready = name.trim() !== '' && codesOf(codes).length > 0
  return (
    <Dialog title={text.title} error={error} onClose={onClose}>
      <form
        className="dialog-choice"
        aria-label={text.title}
        onSubmit={(event) => {
          event.preventDefault()
          if (ready) onCreate(name.trim(), codesOf(codes), archive)
        }}
      >
        <p className="hint">{text.intro}</p>
        <label className="field">
          {text.name}
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          {text.codes}
          <input
            type="text"
            value={codes}
            placeholder={text.codesPlaceholder}
            onChange={(event) => setCodes(event.target.value)}
          />
        </label>
        <label className="field">
          {text.archive}
          <input
            type="file"
            accept=".zip,application/zip"
            onChange={(event) => setArchive(event.target.files?.[0] ?? null)}
          />
        </label>
        <p className="hint">{text.archiveHint}</p>
        <div className="actions">
          <button type="submit" disabled={!ready}>
            {text.create}
          </button>
        </div>
      </form>
      <footer className="dialog-footer">
        <button type="button" onClick={onClose}>
          {messages.cancel}
        </button>
      </footer>
    </Dialog>
  )
}

type ManageSharedProps = {
  /** The projects in use the person works on: only those they own can be archived. */
  projects: Project[]
  archived: Project[]
  error: ErrorCode | null
  onClose: () => void
  onArchive: (project: Project) => void
  onRestore: (project: Project) => void
}

/** The projects of the server a person owns: archived after asking, brought back at once. */
export function ManageSharedProjectsDialog({
  projects,
  archived,
  error,
  onClose,
  onArchive,
  onRestore,
}: ManageSharedProps) {
  const [leaving, setLeaving] = useState<Project | null>(null)
  const text = messages.manageShared
  const owned = projects.filter((project) => project.role === 'owner')

  if (leaving) {
    return (
      <Dialog
        title={text.confirmTitle(leaving.name)}
        error={error}
        onClose={() => setLeaving(null)}
      >
        <p>{text.confirmBody}</p>
        <footer className="dialog-footer">
          <button type="button" onClick={() => setLeaving(null)}>
            {messages.cancel}
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              onArchive(leaving)
              setLeaving(null)
            }}
          >
            {text.confirm}
          </button>
        </footer>
      </Dialog>
    )
  }

  return (
    <Dialog title={text.title} error={error} onClose={onClose}>
      {owned.length === 0 ? (
        <p className="hint">{text.none}</p>
      ) : (
        <ul className="managed">
          {owned.map((project) => (
            <li key={project.id}>
              <div>
                <strong>{project.name}</strong>
              </div>
              <button
                type="button"
                aria-label={text.archiveOf(project.name)}
                onClick={() => setLeaving(project)}
              >
                {text.archive}
              </button>
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <section className="dialog-choice" aria-label={text.archivedTitle}>
          <h3>{text.archivedTitle}</h3>
          <ul className="managed">
            {archived.map((project) => (
              <li key={project.id}>
                <div>
                  <strong>{project.name}</strong>
                </div>
                <button
                  type="button"
                  aria-label={text.restoreOf(project.name)}
                  onClick={() => onRestore(project)}
                >
                  {text.restore}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="dialog-footer">
        <button type="button" onClick={onClose}>
          {messages.close}
        </button>
      </footer>
    </Dialog>
  )
}

type ManageProps = {
  projects: Project[]
  error: ErrorCode | null
  onClose: () => void
  onRemove: (project: Project) => void
  /** The folder of the project was moved: the PM says where it is now. */
  onRelocate: (project: Project) => void
  onSaveBackup: () => void
  onRestoreBackup: () => void
}

/** The list of the projects and what is done rarely: taking one off, moving to another computer. */
export function ManageProjectsDialog({
  projects,
  error,
  onClose,
  onRemove,
  onRelocate,
  onSaveBackup,
  onRestoreBackup,
}: ManageProps) {
  const [leaving, setLeaving] = useState<Project | null>(null)
  const text = messages.manage

  if (leaving) {
    return (
      <Dialog
        title={text.confirmTitle(leaving.name)}
        error={error}
        onClose={() => setLeaving(null)}
      >
        <p>{text.confirmBody}</p>
        <p className="hint">{leaving.folder}</p>
        <footer className="dialog-footer">
          <button type="button" onClick={() => setLeaving(null)}>
            {messages.cancel}
          </button>
          <button type="button" className="danger" onClick={() => onRemove(leaving)}>
            {text.confirm}
          </button>
        </footer>
      </Dialog>
    )
  }

  return (
    <Dialog title={text.title} error={error} onClose={onClose}>
      {projects.length === 0 ? (
        <p className="hint">{text.none}</p>
      ) : (
        <ul className="managed">
          {projects.map((project) => (
            <li key={project.id}>
              <div>
                <strong>{project.name}</strong>
                <p className="hint folder-path">{project.folder}</p>
              </div>
              <button
                type="button"
                aria-label={text.relocateOf(project.name)}
                onClick={() => onRelocate(project)}
              >
                {text.relocate}
              </button>
              <button
                type="button"
                aria-label={text.removeOf(project.name)}
                onClick={() => setLeaving(project)}
              >
                {text.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
      <section className="dialog-choice" aria-label={messages.backup.title}>
        <h3>{messages.backup.title}</h3>
        <p className="hint">{messages.backup.hint}</p>
        <div className="actions">
          <button type="button" onClick={onSaveBackup}>
            {messages.backup.save}
          </button>
          <button type="button" onClick={onRestoreBackup}>
            {messages.backup.restore}
          </button>
        </div>
      </section>
      <footer className="dialog-footer">
        <button type="button" onClick={onClose}>
          {messages.close}
        </button>
      </footer>
    </Dialog>
  )
}
