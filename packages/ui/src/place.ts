import { messages } from './messages.ts'
import type { Section } from './sections.ts'

/**
 * Where the person is in Octo: a project, one of its sections and what is open in it (a
 * conversation, a deliverable, a part of the page). It is what an address names, so that a
 * reload, the back button and a link sent to a colleague lead to the same place.
 */
export type Place = { projectId: string | null; section: Section; item: string | null }
/** A place as an address says it: the section may be missing, or not one Octo knows. */
export type AskedPlace = {
  projectId: string
  section: Section | null
  item: string | null
  /** True when the address names a section, and it is not one Octo knows. */
  unknown: boolean
}

const PROJECTS = 'progetti'
const SECTION_WORDS: Readonly<Record<Section, string>> = {
  today: 'oggi',
  ask: 'chiedi',
  deliverables: 'deliverable',
  dashboard: 'cruscotto',
  hours: 'ore',
  sheet: 'commessa',
  forecast: 'previsionale',
  sources: 'impostazioni',
}
const SECTION_OF_WORD = new Map(
  (Object.entries(SECTION_WORDS) as Array<[Section, string]>).map(([section, word]) => [
    word,
    section,
  ]),
)
const HOME = '/'

/** The address of a place, as a path from where Octo is served. */
export function placePath(place: Place): string {
  if (place.projectId === null) return HOME
  const parts = [PROJECTS, place.projectId, SECTION_WORDS[place.section]]
  if (place.item !== null) parts.push(place.item)
  return `/${parts.map(encodeURIComponent).join('/')}`
}

function decoded(part: string): string | null {
  try {
    return decodeURIComponent(part)
  } catch {
    return null
  }
}

/** The place a path names; null when it names none. */
export function placeOf(path: string): AskedPlace | null {
  const parts = path.split('/').filter((part) => part !== '')
  const [root, project, word, ...rest] = parts.map(decoded)
  if (root !== PROJECTS || project == null || parts.map(decoded).includes(null)) return null
  const section = word == null ? null : (SECTION_OF_WORD.get(word) ?? null)
  const item = section !== null && rest.length > 0 ? rest.join('/') : null
  return { projectId: project, section, item, unknown: word != null && section === null }
}

/**
 * Whether an address leads to nothing this person may see: a project that is not among theirs,
 * a section that is not there, or one their role is not offered. One answer for all of them, so
 * that an address tells nobody whether a project exists.
 */
export function leadsNowhere(
  asked: AskedPlace | null,
  offered: readonly Section[] | null,
): boolean {
  if (asked === null) return false
  if (offered === null || asked.unknown) return true
  return asked.section !== null && !offered.includes(asked.section)
}

/** What the tab of the browser says: the section, the project, Octo. */
export function placeTitle(section: string | null, project: string | null): string {
  return [section, project, messages.appName].filter((part) => part !== null).join(' · ')
}

/**
 * The address bar, as Octo uses it. In a browser it is the real one; in the desktop app there is
 * none, and the places are kept in memory.
 */
export type Addresses = {
  /** The path in the bar now. */
  path(): string
  /** Changes the address: `push` leaves a step to come back to, `replace` does not. */
  go(path: string, how: 'push' | 'replace'): void
  /** Says in the tab where the person is. */
  title(text: string): void
  /** Told the path each time the person goes back or forward; returns how to stop. */
  onBack(listener: (path: string) => void): () => void
}

/** No address bar: the place is remembered here and nobody is told. */
export function memoryAddresses(): Addresses {
  let now = HOME
  return {
    path: () => now,
    go(path) {
      now = path
    },
    title() {},
    onBack: () => () => undefined,
  }
}

/** The parts of a browser window the addresses use. */
type AddressWindow = Pick<Window, 'location' | 'history' | 'addEventListener'> & {
  removeEventListener: Window['removeEventListener']
  document: Pick<Document, 'title'>
}

/** The address bar of a browser. */
export function browserAddresses(page: AddressWindow): Addresses {
  return {
    path: () => page.location.pathname,
    go(path, how) {
      if (how === 'push') page.history.pushState(null, '', path)
      else page.history.replaceState(null, '', path)
    },
    title(text) {
      page.document.title = text
    },
    onBack(listener) {
      const told = () => listener(page.location.pathname)
      page.addEventListener('popstate', told)
      return () => page.removeEventListener('popstate', told)
    },
  }
}
