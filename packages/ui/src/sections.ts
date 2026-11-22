import type { Role } from '@octo/domain'
import { messages } from './messages.ts'

/**
 * The places of a project the PM moves among. «Ore» and «Previsionale» are places, reached from
 * a signal or an error, and parts of «Commessa»: the list of the sections does not name them.
 */
export const SECTIONS = [
  'today',
  'ask',
  'deliverables',
  'dashboard',
  'hours',
  'sheet',
  'forecast',
  'sources',
] as const
export type Section = (typeof SECTIONS)[number]

const SHEET_PLACES: readonly Section[] = ['hours', 'forecast']
/** The section of the list a place is in. */
export const listedSection = (place: Section): Section =>
  SHEET_PLACES.includes(place) ? 'sheet' : place
/** The sections the list names, in its order. */
export const LISTED_SECTIONS = SECTIONS.filter((section) => !SHEET_PLACES.includes(section))

export const SECTION_LABELS: Readonly<Record<Section, string>> = {
  today: messages.todayTab,
  ask: messages.ask,
  deliverables: messages.deliverablesTab,
  dashboard: messages.dashboardTab,
  hours: messages.hoursTab,
  sheet: messages.sheetTab,
  forecast: messages.forecastTab,
  sources: messages.sourcesTab,
}

/** The sections by how often they are used: daily work first, what is set once last. */
export const SECTION_GROUPS: ReadonlyArray<{ title: string; sections: readonly Section[] }> = [
  { title: messages.nav.daily, sections: ['today'] },
  { title: messages.nav.work, sections: ['ask', 'deliverables', 'dashboard'] },
  { title: messages.nav.monthly, sections: ['sheet'] },
  { title: messages.nav.project, sections: ['sources'] },
]

/**
 * The sections that stay mounted once opened, while the project is the same: a request to Claude
 * or a long reading goes on there while the PM is elsewhere. The settings start again each time.
 */
export const KEPT_SECTIONS: readonly Section[] = [
  'today',
  'ask',
  'deliverables',
  'dashboard',
  'sheet',
]

/**
 * What the place the interface is opened from offers. The desktop app offers everything, on the
 * folders of the computer; the server offers the shared projects and, for now, some sections.
 */
export type Served = {
  sections: readonly Section[]
  /** True: the projects are folders of this computer, added, moved and removed from here. */
  local: boolean
}
export const SERVED_ON_DESKTOP: Served = { sections: SECTIONS, local: true }
export const SERVED_BY_SERVER: Served = {
  sections: ['today', 'ask', 'deliverables', 'dashboard', 'sheet', 'sources'],
  local: false,
}
/** Who is responsible for a business unit sees the figures of its projects, and nothing else. */
const SERVED_TO_A_UNIT: Served = { sections: ['sheet'], local: false }

/** What the server offers of a shared project to who has a role on it. */
export const servedByServerAs = (role: Role | undefined): Served =>
  role === 'bu_manager' ? SERVED_TO_A_UNIT : SERVED_BY_SERVER
