import type { Role } from './access/access.ts'
/** A project is a folder on the PM's computer: the folder is the memory. */
export type Project = {
  id: string
  name: string
  folder: string
  addedAt: string
  /** The id of the person who added it; absent in what was added before Octo had a sign-in. */
  owner?: string | undefined
  /** True: the project lives on the server, shared; absent: a folder of this computer. */
  shared?: boolean | undefined
  /** On a shared project: what who looks at it is there. */
  role?: Role | undefined
}

const PATH_SEPARATORS = /[\\/]+/
const FALLBACK_PROJECT_NAME = 'Progetto'

/** The last segment of a folder path, on Windows and on POSIX. */
export function projectNameFromFolder(folder: string): string {
  const segments = folder.split(PATH_SEPARATORS).filter((segment) => segment.length > 0)
  return segments.at(-1) ?? FALLBACK_PROJECT_NAME
}

/**
 * A path chosen on this computer as a path from the project folder, with `/` between its parts;
 * null when it is not inside the folder. Octo reads and writes only there.
 */
export function pathInProject(projectFolder: string, path: string): string | null {
  const parts = (value: string): string[] =>
    value
      .normalize('NFC')
      .split(PATH_SEPARATORS)
      .filter((segment) => segment.length > 0)
  const root = parts(projectFolder)
  const target = parts(path)
  const inside = target.length > root.length && root.every((segment, at) => segment === target[at])
  return inside ? target.slice(root.length).join('/') : null
}

export function sameFolder(a: string, b: string): boolean {
  return normalizeFolder(a) === normalizeFolder(b)
}

function normalizeFolder(folder: string): string {
  return folder.replace(/[\\/]+$/, '').normalize('NFC')
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters cannot be in a folder name.
const FORBIDDEN_IN_NAME = /[<>:"/\\|?*\u0000-\u001F]/
const MAX_NAME_LENGTH = 80

/** The name of a new project as the name of its folder; null when no system would accept it. */
export function projectFolderName(name: string): string | null {
  const clean = name.trim().replace(/\s+/g, ' ')
  const usable =
    clean !== '' &&
    clean.length <= MAX_NAME_LENGTH &&
    !FORBIDDEN_IN_NAME.test(clean) &&
    !clean.startsWith('.') &&
    !clean.endsWith('.')
  return usable ? clean : null
}

/** A file a new project starts with. */
export type StarterFile = { path: string; content: string }

const note = (title: string, body: string): string => `# ${title}\n\n${body}\n`

/**
 * What the folder of a new project holds: a place for each kind of material and a note that
 * says what goes where. Octo reads all of it, wherever a file is put; the folders only help
 * the people.
 */
export function starterFiles(name: string): StarterFile[] {
  return [
    {
      path: 'LEGGIMI.md',
      content: note(
        name,
        [
          'Cartella del progetto, creata da Octo. Metti qui tutto quello che riguarda il progetto: Octo lo legge e risponde citando i file.',
          '',
          '- `Contratti/`: ordini, offerte, capitolati, verbali di consegna.',
          '- `Documenti/`: analisi, specifiche, presentazioni, fogli di calcolo.',
          '- `Riunioni/`: trascrizioni e appunti, un file per riunione con la data nel nome.',
          '- `Tracker/`: le esportazioni del tracker, se non lo leggi da «Fonti».',
          '- `_octo/`: quello che scrive Octo (posta, testi estratti, deliverable). Non serve toccarla.',
          '',
          'Le cartelle sono un suggerimento: puoi rinominarle o aggiungerne altre.',
        ].join('\n'),
      ),
    },
    {
      path: 'Contratti/LEGGIMI.md',
      content: note('Contratti', 'Ordini, offerte, capitolati, verbali di consegna.'),
    },
    {
      path: 'Documenti/LEGGIMI.md',
      content: note('Documenti', 'Analisi, specifiche, presentazioni, fogli di calcolo.'),
    },
    {
      path: 'Riunioni/LEGGIMI.md',
      content: note(
        'Riunioni',
        'Trascrizioni e appunti: un file per riunione, con la data nel nome.',
      ),
    },
    {
      path: 'Tracker/LEGGIMI.md',
      content: note('Tracker', 'Le esportazioni del tracker, quando non lo leggi da «Fonti».'),
    },
  ]
}

/** What a file of the project is opened as: documents only. */
const DOCUMENT_EXTENSIONS = new Set([
  'md',
  'markdown',
  'txt',
  'csv',
  'json',
  'vtt',
  'log',
  'pdf',
  'docx',
  'xlsx',
  'pptx',
])

/**
 * Whether a file may be handed to the system to open. A path can come from what a model read in
 * the project, and a shared folder can hold a script or a program: only what is a document by its
 * name is opened; anything else is shown in its folder, for the person to decide.
 */
export function opensAsDocument(path: string): boolean {
  const name = path.split(PATH_SEPARATORS).at(-1) ?? ''
  const dot = name.lastIndexOf('.')
  return dot > 0 && DOCUMENT_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}
