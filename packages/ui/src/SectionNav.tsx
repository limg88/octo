import type { KeyboardEvent } from 'react'
import { messages } from './messages.ts'
import { Spinner } from './Spinner.tsx'
import {
  LISTED_SECTIONS,
  listedSection,
  SECTION_GROUPS,
  SECTION_LABELS,
  type Section,
} from './sections.ts'

type Props = {
  current: Section
  onSelect: (section: Section) => void
  /** How many things wait in a section, said beside its name; nothing is said of zero. */
  counts?: Partial<Record<Section, { count: number; label: string }>>
  /** The sections where Claude is working now: each says so, wherever the PM is. */
  working?: readonly Section[]
  /** The sections offered here; all of them unless told otherwise. */
  offered?: readonly Section[]
}

/** Where the arrow keys go from a section: the one before or after it, round the list. */
const STEPS: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowUp: -1,
  // On a narrow screen the sections are in a row.
  ArrowRight: 1,
  ArrowLeft: -1,
}

/**
 * The sections of a project in the sidebar, grouped by how often they are used. One list for the
 * keyboard: the arrows move through all of it, whatever the group.
 */
export function SectionNav({
  current: place,
  onSelect,
  counts = {},
  working = [],
  offered = LISTED_SECTIONS,
}: Props) {
  const current = listedSection(place)
  const shown = LISTED_SECTIONS.filter((section) => offered.includes(section))
  function onKey(event: KeyboardEvent<HTMLButtonElement>, section: Section) {
    const step = STEPS[event.key]
    if (step === undefined) return
    event.preventDefault()
    const next = shown[(shown.indexOf(section) + step + shown.length) % shown.length]
    if (next === undefined) return
    onSelect(next)
    document.getElementById(tabId(next))?.focus()
  }

  return (
    <div className="section-nav">
      {SECTION_GROUPS.filter((group) =>
        group.sections.some((section) => shown.includes(section)),
      ).map((group) => (
        <div
          key={group.title}
          className="section-group"
          role="tablist"
          aria-orientation="vertical"
          aria-label={group.title}
        >
          <span className="section-group-title" aria-hidden="true">
            {group.title}
          </span>
          {group.sections
            .filter((section) => shown.includes(section))
            .map((section) => (
              <button
                key={section}
                id={tabId(section)}
                type="button"
                role="tab"
                aria-selected={current === section}
                aria-controls={SECTION_PANEL_ID}
                tabIndex={current === section ? 0 : -1}
                className={current === section ? 'nav-item nav-item-selected' : 'nav-item'}
                onClick={() => onSelect(section)}
                onKeyDown={(event) => onKey(event, section)}
              >
                {SECTION_LABELS[section]}
                {working.includes(section) && (
                  <span
                    className="nav-working"
                    role="img"
                    aria-label={messages.nav.working}
                    title={messages.nav.working}
                  >
                    <Spinner />
                  </span>
                )}
                {(counts[section]?.count ?? 0) > 0 && (
                  <span className="nav-count" title={counts[section]?.label}>
                    {counts[section]?.count}
                  </span>
                )}
              </button>
            ))}
        </div>
      ))}
    </div>
  )
}

/** The panel the sections show their page in: one, whatever the section. */
export const SECTION_PANEL_ID = 'section-panel'
/** The id of the tab of a section, by which its panel is named. */
export const tabId = (section: Section): string => `section-${section}`
