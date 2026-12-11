// What the demos that walk the stage of the trials (deploy/prove/scena.ts) share: starting it on
// free ports, its door for who runs the trial, entering as one of its people, counting the checks.
import { type ChildProcess, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import type { Page } from 'playwright'

const STAGE = fileURLToPath(new URL('../../deploy/prove/scena.ts', import.meta.url))
const READY = 'STAGE READY'
const STARTS_WITHIN_MS = 60_000
export const SIGN_IN = 'Entra con l’utente aziendale'
export const SIGN_OUT = 'Esci'

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as { port: number }
  await new Promise((resolve) => probe.close(resolve))
  return port
}

export type Stage = {
  origin: string
  /** Asks the door of who runs the trial: `worker?on=0`, `slow?ms=…`, … */
  control(command: string): Promise<string>
  stop(): Promise<void>
}

/** Starts the stage on free ports and waits for the line that says it is ready. */
export async function startStage(env: Record<string, string> = {}): Promise<Stage> {
  const port = await freePort()
  const controlPort = await freePort()
  const stage: ChildProcess = spawn(process.execPath, [STAGE], {
    env: {
      ...process.env,
      OCTO_PORT: String(port),
      OCTO_SCENE_CONTROL_PORT: String(controlPort),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    const late = setTimeout(
      () => reject(new Error('the stage did not start in time')),
      STARTS_WITHIN_MS,
    )
    stage.stdout?.on('data', (chunk: Buffer) => {
      if (!chunk.toString().includes(READY)) return
      clearTimeout(late)
      resolve()
    })
    stage.once('exit', () => reject(new Error('the stage stopped while starting')))
  })
  return {
    origin: `http://localhost:${port}`,
    control: async (command) =>
      (await (await fetch(`http://127.0.0.1:${controlPort}/${command}`)).text()).trim(),
    async stop() {
      stage.kill('SIGTERM')
      await new Promise((resolve) => stage.once('exit', resolve))
    },
  }
}

/** The checks of a demo: each is said as it is made, and those not as expected are counted. */
export function checking() {
  let failed = 0
  return {
    check(what: string, right: boolean, found = ''): void {
      if (!right) failed += 1
      console.log(`   ${right ? 'OK' : 'NON ATTESO'}  ${what}${found ? ` (${found})` : ''}`)
    },
    /** Says how it went and sets the exit code of the demo. */
    close(): void {
      console.log(failed === 0 ? '\nTutto come atteso.' : `\n${failed} controlli non attesi.`)
      process.exitCode = failed === 0 ? 0 : 1
    },
  }
}

/** Signs in as one of the people of the stage, from the page of the fake sign-in. */
export async function enterAs(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: SIGN_IN }).click()
  await page.getByRole('link', { name: `Entra come ${name}` }).click()
  await page.getByText(`Sei ${name}`).waitFor()
}

export async function leave(page: Page): Promise<void> {
  await page.getByRole('button', { name: SIGN_OUT }).click()
  await page.getByRole('button', { name: SIGN_IN }).waitFor()
}
