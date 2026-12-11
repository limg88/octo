/**
 * The role of the app the organization gives who is responsible for a business unit:
 * `Octo.Bu.<name of the unit>`, assigned to a group. A person may have more than one.
 */
const BU_ROLE = /^octo\.bu\.(.+)$/i

/** A business unit as it is compared: its name without case or spaces around. */
export const buKey = (name: string): string => name.trim().toLocaleLowerCase('en')

/** The business units the roles of a person make them responsible for. */
export function managedUnits(roles: readonly string[]): string[] {
  const units = roles.flatMap((role) => {
    const unit = buKey(BU_ROLE.exec(role.trim())?.[1] ?? '')
    return unit === '' ? [] : [unit]
  })
  return [...new Set(units)]
}

/** A delegation: an owner lets another person work on the project as they do, until taken back. */
export type Delegation = {
  /** The address the delegate signs in with. */
  delegate: string
  /** The owner who gave it: the delegation holds while they own the project. */
  by: { id: string; name: string; address: string }
  at: string
}

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_ADDRESS_CHARS = 254

/** The address of a delegate as it is kept and compared; null for what is not an address. */
export function delegateAddress(typed: string): string | null {
  const address = typed.trim().toLowerCase()
  return ADDRESS.test(address) && address.length <= MAX_ADDRESS_CHARS ? address : null
}

const domainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1)

/**
 * The domain of the address typed for a delegate when it is another one than that of who
 * delegates; null when it is the same, or when one of the two is not an address to compare.
 */
export function outsideDomainOf(own: string, typed: string): string | null {
  const mine = delegateAddress(own)
  const theirs = delegateAddress(typed)
  if (mine === null || theirs === null) return null
  return domainOf(mine) === domainOf(theirs) ? null : domainOf(theirs)
}
