/** What the company system says of the money of a project code, as it was last published. */
export type CodeEconomics = {
  code: string
  name: string
  ordered: number | null
  invoiced: number | null
  recognized: number | null
}

/** The same with what the code computes from it: never a figure a model wrote. */
export type CodeIndicators = CodeEconomics & {
  /** What is ordered and not yet invoiced; null when either is not known. */
  toInvoice: number | null
  /** How much of what is ordered was recognised as revenue, from 0 to 1; null when not known. */
  recognizedShare: number | null
}

export type ProjectIndicators = {
  /** The period the figures are of, `YYYY-MM`; null when nothing was ever published. */
  period: string | null
  publishedAt: string | null
  codes: CodeIndicators[]
  total: Omit<CodeIndicators, 'code' | 'name'>
}

const CENTS = 100
const rounded = (amount: number): number => Math.round(amount * CENTS) / CENTS
/** The sum of what is known; null when nothing is. */
const sum = (amounts: ReadonlyArray<number | null>): number | null => {
  const known = amounts.filter((amount): amount is number => amount !== null)
  return known.length === 0 ? null : rounded(known.reduce((total, amount) => total + amount, 0))
}

function computed(figures: Omit<CodeEconomics, 'code' | 'name'>) {
  const { ordered, invoiced, recognized } = figures
  return {
    ordered,
    invoiced,
    recognized,
    toInvoice: ordered === null || invoiced === null ? null : rounded(ordered - invoiced),
    recognizedShare:
      ordered === null || recognized === null || ordered === 0 ? null : recognized / ordered,
  }
}

/** The indicators of a project from the economics of its codes: sums and ratios, nothing else. */
export function indicatorsOf(
  codes: readonly CodeEconomics[],
  published: { period: string; at: string } | null,
): ProjectIndicators {
  const sorted = [...codes].sort((one, other) => one.code.localeCompare(other.code))
  return {
    period: published?.period ?? null,
    publishedAt: published?.at ?? null,
    codes: sorted.map((code) => ({ code: code.code, name: code.name, ...computed(code) })),
    total: computed({
      ordered: sum(sorted.map((code) => code.ordered)),
      invoiced: sum(sorted.map((code) => code.invoiced)),
      recognized: sum(sorted.map((code) => code.recognized)),
    }),
  }
}

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/
export const isPeriod = (period: string): boolean => PERIOD.test(period)
