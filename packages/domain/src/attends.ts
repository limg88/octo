const normalizedName = (name: string): string[] =>
  name
    .replace(/<[^<>]*>/g, ' ')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length > 1)

/** Whether a person is among those a meeting invites: every word of the name is in one of them. */
export function attends(owner: string, attendees: readonly string[]): boolean {
  const words = normalizedName(owner)
  if (words.length === 0) return false
  return attendees.some((attendee) => {
    const invited = new Set(normalizedName(attendee))
    return words.every((word) => invited.has(word))
  })
}

/** The names a recorder gives to a voice it does not know: they are nobody. */
const PLACEHOLDER =
  /^(?:unknown(?: speaker)?|sconosciut[oa]|(?:speaker|microfono|interlocutore|partecipante|voce|relatore)\s*\d*)$/i

/** Whether a name is one a recorder made up for a voice, not a person. */
export const isPlaceholderName = (name: string): boolean => PLACEHOLDER.test(name.trim())

/** The people a text names, separated by commas: each once, the voices nobody knows left out. */
export function namedPeople(text: string): string[] {
  const names = text
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '' && !isPlaceholderName(name))
  return [...new Set(names)]
}

/**
 * Who of a team a name stands for. A name written in part («Roberto») is the one person of the
 * team whose name holds all its words; when two do, or none, it stays as it was written.
 */
export function fullNameAmong(name: string, team: readonly string[]): string {
  const words = normalizedName(name)
  if (words.length === 0) return name
  const matching = team.filter((person) => {
    const known = new Set(normalizedName(person))
    return words.every((word) => known.has(word))
  })
  const [only] = matching
  return matching.length === 1 && only !== undefined ? only : name
}
