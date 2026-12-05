/**
 * A text being written, kept for the tab of the browser it is written in: a reload, or a sign-in
 * that ended, does not lose it. It is not sent anywhere, and closing the tab forgets it.
 */
const PREFIX = 'octo.draft.'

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
