/**
 * The texts of Octo were written for the app on a computer, where who reads and evaluates is
 * Claude Code. On a server it is the model the server was given («Modello del server»), whatever
 * its maker: there the same texts name «il modello». Claude Code, the program, keeps its name.
 */
const NAMED = /\b(?:(da|di|a) )?Claude\b(?! Code)/gi
const WITH_ARTICLE: Readonly<Record<string, string>> = { da: 'dal', di: 'del', a: 'al' }
/** A sentence starts at the start of the text or after a full stop. */
const STARTS_SENTENCE = /(?:^|[.!?…]\s+)$/

function renamed(text: string): string {
  return text.replace(NAMED, (found: string, before: string | undefined, at: number) => {
    if (before !== undefined) {
      const joined = WITH_ARTICLE[before.toLowerCase()] ?? before
      const capital = before[0] !== before[0]?.toLowerCase()
      return `${capital ? joined[0]?.toUpperCase() + joined.slice(1) : joined} modello`
    }
    if (!found.startsWith('C')) return found
    return STARTS_SENTENCE.test(text.slice(0, at)) ? 'Il modello' : 'il modello'
  })
}

type Texts = { [key: string]: unknown }

/**
 * Changes the texts in place, so that what was already taken from them (a group of texts kept by
 * a page) says the same, and gives them back. Called once, before the first page, by an app that
 * shows only projects of a server.
 */
export function engineWords<T extends object>(texts: T): T {
  const all = texts as Texts
  for (const [key, value] of Object.entries(all)) {
    if (typeof value === 'string') all[key] = renamed(value)
    else if (typeof value === 'function') {
      const say = value as (...given: unknown[]) => unknown
      all[key] = (...given: unknown[]) => {
        const said = say(...given)
        return typeof said === 'string' ? renamed(said) : said
      }
    } else if (value !== null && typeof value === 'object') engineWords(value)
  }
  return texts
}
