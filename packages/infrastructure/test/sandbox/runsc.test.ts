import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CalculationLimits } from '@octo/application'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  bundleConfig,
  createRefusingCalculator,
  createRunscCalculator,
  type RunscConfig,
  runscArguments,
  WORK_MOUNT,
} from '../../src/sandbox/runsc.ts'

const FAKE_RUNSC = fileURLToPath(new URL('./fake-runsc.ts', import.meta.url))
const LIMITS: CalculationLimits = {
  timeoutMs: 10_000,
  memoryMb: 256,
  outputBytes: 10_000,
  fileBytes: 100_000,
}
const bytes = (text: string) => new TextEncoder().encode(text)
const CONFIG = (workRoot: string): RunscConfig => ({
  runsc: FAKE_RUNSC,
  rootfs: '/',
  python: 'python3',
  workRoot,
  user: { uid: 65534, gid: 65534 },
})

describe('the bundle of a calculation', () => {
  const config: RunscConfig = {
    runsc: '/usr/local/bin/runsc',
    rootfs: '/opt/octo/rootfs',
    python: '/usr/bin/python3',
    workRoot: '/tmp',
    user: { uid: 65534, gid: 65534 },
  }

  it('is read-only but its folder, runs as nobody, without network or capabilities', () => {
    const bundle = bundleConfig(config, '/tmp/calcolo-1/work', LIMITS)
    expect(bundle.root).toEqual({ path: '/opt/octo/rootfs', readonly: true })
    expect(bundle.process.user).toEqual({ uid: 65534, gid: 65534 })
    expect(bundle.process.noNewPrivileges).toBe(true)
    expect(bundle.process.capabilities).toEqual({ bounding: [], effective: [], permitted: [] })
    expect(bundle.linux.namespaces.map(({ type }) => type)).toContain('network')
    expect(bundle.mounts.filter(({ options }) => options?.includes('rw'))).toEqual([
      expect.objectContaining({ destination: WORK_MOUNT, source: '/tmp/calcolo-1/work' }),
    ])
    expect(bundle.linux.resources.memory.limit).toBe(256 * 1024 * 1024)
    expect(runscArguments('/s', '/b', 'octo-1')).toEqual([
      '--network=none',
      '--root=/s',
      'run',
      '--bundle=/b',
      'octo-1',
    ])
  })
})

// The stand-in is a script the system starts by its first line, and runsc itself is of Linux
// alone: on Windows there is nothing to start, and no calculation of the server runs there.
const withStandIn = process.platform === 'win32' ? it.skip : it

describe('a calculation through the adapter (a stand-in for runsc: no isolation is tested)', () => {
  let workRoot: string
  let calculator: ReturnType<typeof createRunscCalculator>

  beforeAll(async () => {
    workRoot = await mkdtemp(join(tmpdir(), 'octo-calc-'))
    calculator = createRunscCalculator(CONFIG(workRoot))
  })
  afterAll(() => rm(workRoot, { recursive: true, force: true }))

  withStandIn(
    'gives the files, returns what the script left and throws its folder away',
    async () => {
      const done = await calculator.run({
        script: [
          "rows = open('dati/ore.csv').read().split()",
          'total = sum(int(row) for row in rows)',
          "open('totale.txt', 'w').write(str(total))",
          'print(total)',
        ].join('\n'),
        files: new Map([['dati/ore.csv', bytes('8\n4\n6\n')]]),
        limits: LIMITS,
      })
      expect(done.exit).toEqual({ kind: 'done', code: 0 })
      expect(done.said.trim()).toBe('18')
      expect(new TextDecoder().decode(done.files.get('totale.txt'))).toBe('18')
      expect([...done.files.keys()].sort()).toEqual(['dati/ore.csv', 'totale.txt'])
      expect(await readdir(workRoot)).toEqual([])
    },
  )

  withStandIn('stops a run at the time, the output and the files allowed', async () => {
    const run = (script: string, limits: Partial<CalculationLimits> = {}) =>
      calculator.run({ script, files: new Map(), limits: { ...LIMITS, ...limits } })
    expect((await run('while True: pass', { timeoutMs: 500 })).exit).toEqual({
      kind: 'limit',
      limit: 'time',
    })
    const loud = await run("print('x' * 50000)", { outputBytes: 100 })
    expect(loud.exit).toEqual({ kind: 'limit', limit: 'output' })
    expect(loud.said.length).toBeLessThanOrEqual(100)
    expect(
      (await run("open('grande.bin', 'w').write('x' * 2000)", { fileBytes: 1000 })).exit,
    ).toEqual({
      kind: 'limit',
      limit: 'files',
    })
    expect((await run('raise MemoryError()')).exit).toEqual({ kind: 'limit', limit: 'memory' })
    expect((await run('import sys; sys.exit(3)')).exit).toEqual({ kind: 'done', code: 3 })
    expect(await readdir(workRoot)).toEqual([])
  })

  afterEach(() => vi.unstubAllEnvs())

  withStandIn('never brings back a link the script left, to a file of the worker', async () => {
    const secret = join(workRoot, '..', `segreto-${process.pid}.txt`)
    await writeFile(secret, 'segreto-del-worker')
    try {
      const done = await calculator.run({
        script: `import os; os.symlink(${JSON.stringify(secret)}, 'uscita.txt')`,
        files: new Map(),
        limits: LIMITS,
      })
      expect(done.exit).toEqual({ kind: 'done', code: 0 })
      expect([...done.files.keys()]).toEqual([])
    } finally {
      await rm(secret, { force: true })
    }
  })

  withStandIn(
    'refuses a calculation whose container never started, and gives nothing back',
    async () => {
      vi.stubEnv('OCTO_FAKE_RUNSC_START_FAILS', '1')
      await expect(
        calculator.run({
          script: "print('mai')",
          files: new Map([['dati.txt', bytes('x')]]),
          limits: LIMITS,
        }),
      ).rejects.toMatchObject({ code: 'fence_unavailable' })
      expect(await readdir(workRoot)).toEqual([])
    },
  )

  withStandIn(
    'takes the network namespace runsc leaves in its state off, before throwing the run away',
    async () => {
      const unmounted = join(workRoot, '..', `smontati-${process.pid}.txt`)
      const umount = join(workRoot, '..', `umount-${process.pid}.sh`)
      await writeFile(umount, `#!/bin/sh\necho "$1" >> ${unmounted}\n`, { mode: 0o755 })
      try {
        const done = await createRunscCalculator({ ...CONFIG(workRoot), umount }).run({
          script: "print('ciao')",
          files: new Map(),
          limits: LIMITS,
        })
        expect(done.said.trim()).toBe('ciao')
        expect(await readFile(unmounted, 'utf8')).toMatch(/\/state\/null-netns\n$/)
      } finally {
        await rm(unmounted, { force: true })
        await rm(umount, { force: true })
      }
    },
  )

  withStandIn('gives nothing back while the container is not proven gone', async () => {
    vi.stubEnv('OCTO_FAKE_RUNSC_DELETE_FAILS', '1')
    await expect(
      calculator.run({
        script: "open('esito.txt', 'w').write('x')",
        files: new Map(),
        limits: LIMITS,
      }),
    ).rejects.toMatchObject({ code: 'fence_unavailable' })
    expect(await readdir(workRoot)).toEqual([])
  })

  it('refuses a file named outside its folder, and a sandbox that is not there', async () => {
    await expect(
      calculator.run({
        script: '',
        files: new Map([['../fuori.txt', bytes('x')]]),
        limits: LIMITS,
      }),
    ).rejects.toMatchObject({ code: 'fence_unavailable' })
    const missing = createRunscCalculator({
      runsc: join(workRoot, 'runsc-che-non-esiste'),
      rootfs: '/',
      python: 'python3',
      workRoot,
      user: { uid: 1, gid: 1 },
    })
    await expect(
      missing.run({ script: '', files: new Map(), limits: LIMITS }),
    ).rejects.toMatchObject({
      code: 'fence_unavailable',
    })
    await expect(
      createRefusingCalculator().run({ script: '', files: new Map(), limits: LIMITS }),
    ).rejects.toMatchObject({ code: 'fence_unavailable' })
  })
})
