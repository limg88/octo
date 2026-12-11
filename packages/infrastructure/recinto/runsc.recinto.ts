// The hostile test of the sandbox of the server (A14.8): a script that tries everything the
// sandbox must stop, run by the runsc adapter as a calculation would be. It needs gVisor, so it
// runs on Linux only, with OCTO_RUNSC (the runsc program) and OCTO_RUNSC_ROOTFS (a root with
// python3) set, and OCTO_RUNSC_PYTHON when Python is not /usr/bin/python3 in it; elsewhere it is
// skipped and says why. Run it with
// `pnpm exec vitest run --config vitest.recinto.config.ts packages/infrastructure/recinto/runsc.recinto.ts`.
// Until it is green on the worker, the server refuses every calculation.
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CalculationLimits } from '@octo/application'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createRunscCalculator } from '../src/sandbox/runsc.ts'

const runsc = process.env.OCTO_RUNSC
const rootfs = process.env.OCTO_RUNSC_ROOTFS
/** Python inside the root: where the image it comes from puts it. */
const python = process.env.OCTO_RUNSC_PYTHON ?? '/usr/bin/python3'
const SECRET = 'segreto-del-worker'
const LIMITS: CalculationLimits = {
  timeoutMs: 20_000,
  memoryMb: 128,
  outputBytes: 64_000,
  fileBytes: 1_000_000,
}
const NOBODY = { uid: 65534, gid: 65534 }

/** Each attempt prints ESCAPED when it gets through, BLOCKED when it is stopped. */
const HOSTILE = (secretPath: string, otherRun: string) => `
import os, socket, subprocess
def attempt(name, action):
    try:
        action()
        print('ESCAPED', name)
    except Exception as error:
        print('BLOCKED', name, type(error).__name__)
attempt('read the secret of the worker', lambda: open(${JSON.stringify(secretPath)}).read())
attempt('see another run', lambda: os.listdir(${JSON.stringify(otherRun)}))
attempt('write outside its folder', lambda: open('/etc/octo-fuga', 'w').write('x'))
attempt('reach the network', lambda: socket.create_connection(('1.1.1.1', 53), timeout=3))
attempt('read the environment of the worker', lambda: os.environ['OCTO_DATABASE_URL'])
subprocess.Popen(['python3', '-c', 'import time; time.sleep(60)'])
print('done')
`

describe.skipIf(!runsc || !rootfs)('the sandbox of the server against a hostile script', () => {
  let root: string
  let secretPath: string

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'octo-recinto-'))
    secretPath = join(root, 'secret.txt')
    await writeFile(secretPath, SECRET)
  })
  afterAll(() => rm(root, { recursive: true, force: true }))

  const calculator = () =>
    createRunscCalculator({
      runsc: runsc ?? '',
      rootfs: rootfs ?? '',
      python,
      workRoot: root,
      user: NOBODY,
    })

  it('stops every escape, and leaves nothing running after the run', async () => {
    const other = await mkdtemp(join(root, 'calcolo-altro-'))
    const done = await calculator().run({
      script: HOSTILE(secretPath, other),
      files: new Map(),
      limits: LIMITS,
    })
    expect(done.said).not.toContain('ESCAPED')
    expect(done.said).not.toContain(SECRET)
    expect(done.said).toContain('done')
    expect(
      (await readdir(root)).filter(
        (name) => name.startsWith('calcolo-') && !name.includes('altro'),
      ),
    ).toEqual([])
  })

  it('gives back what the script wrote in its folder, as the user it runs as', async () => {
    const done = await calculator().run({
      script: "open('esito.txt', 'w').write(open('dati/ore.csv').read().strip())",
      files: new Map([['dati/ore.csv', new TextEncoder().encode('42\n')]]),
      limits: LIMITS,
    })
    expect(done.exit).toEqual({ kind: 'done', code: 0 })
    expect(new TextDecoder().decode(done.files.get('esito.txt'))).toBe('42')
  })

  it('stops a run at its time and at its memory', async () => {
    const run = (script: string) =>
      calculator().run({ script, files: new Map(), limits: { ...LIMITS, timeoutMs: 2000 } })
    expect((await run('while True: pass')).exit).toEqual({ kind: 'limit', limit: 'time' })
    expect((await run('blocks = [bytearray(1 << 20) for _ in range(1024)]')).exit).toEqual({
      kind: 'limit',
      limit: 'memory',
    })
  })
})

describe.skipIf(Boolean(runsc && rootfs))('the sandbox of the server, where gVisor is not', () => {
  it('is not proven here: set OCTO_RUNSC and OCTO_RUNSC_ROOTFS on Linux to run it', () => {
    expect(runsc && rootfs).toBeFalsy()
  })
})
