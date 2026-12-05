/**
 * A text being written, kept for the tab of the browser it is written in: a reload, or a sign-in
 * that ended, does not lose it. It is not sent anywhere, and closing the tab forgets it.
 */
const PREFIX = 'octo.draft.'
const OWNER = 'octo.drafts-of'

/** What was being written under a name; empty when nothing was, or when nothing can be kept. */
export function keptDraft(name: string): string {
  try {
    return window.sessionStorage.getItem(PREFIX + name) ?? ''
  } catch {
    return ''
  }
}

/** Keeps what is being written under a name; an empty text forgets it. */
export function keepDraft(name: string, text: string): void {
  try {
    if (text === '') window.sessionStorage.removeItem(PREFIX + name)
    else window.sessionStorage.setItem(PREFIX + name, text)
  } catch {
    // A browser that keeps nothing: the text is lost at the reload, as it was before.
  }
}

/** Forgets every text being written: who signs out leaves nothing of theirs in the tab. */
export function forgetDrafts(): void {
  try {
    const store = window.sessionStorage
    const names = Array.from({ length: store.length }, (_, at) => store.key(at))
    for (const name of names) if (name?.startsWith(PREFIX)) store.removeItem(name)
    store.removeItem(OWNER)
  } catch {
    // Nothing was kept.
  }
}

/** Says who is signed in: what another person was writing in this tab is not theirs to see. */
export function draftsOf(person: string): void {
  try {
    if (window.sessionStorage.getItem(OWNER) === person) return
    forgetDrafts()
    window.sessionStorage.setItem(OWNER, person)
  } catch {
    // Nothing is kept.
  }
}
