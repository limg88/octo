// What the demos of A14 print: numbered steps, checks that stop the demo when they fail.
let steps = 0

export function step(title: string): void {
  steps += 1
  console.log(`\n${steps}. ${title}`)
}

export function ok(holds: boolean, what: string): void {
  if (!holds) throw new Error(`NON RIUSCITO: ${what}`)
  console.log(`   OK  ${what}`)
}

export const say = (line: string): void => console.log(`   ${line}`)
