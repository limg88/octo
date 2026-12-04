import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { chown, mkdir, mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import type { CalculationExit, CalculationLimits, Calculator } from '@octo/application'
import { DomainError } from '@octo/domain'

/** Where the sandbox is on the worker: gVisor's runsc and a root with Python and openpyxl. */
export type RunscConfig = {
  /** The path of the runsc program. */
  runsc: string
  /** The root of the container, read-only: Python, openpyxl, nothing of Octo. */
  rootfs: string
  /** Python inside that root. */
  python: string
  /** Where a work folder is made for each run, and thrown away at the end. */
  workRoot: string
  /** Who the script runs as inside: never root. */
  user: { uid: number; gid: number }
  /** The program that takes a mount off; absent: `umount`. */
  umount?: string
}

/** Inside the container: the work folder, and the script in it. */
export const WORK_MOUNT = '/work'
const SCRIPT_FILE = '.octo-script.py'
const BYTES_PER_MB = 1024 * 1024
const KILLED_BY_KERNEL = 137
const OCI_VERSION = '1.0.2'
/** What runsc mounts in its state for a sandbox with no network, and keeps after the run. */
const NULL_NETNS = 'null-netns'
const ROOT_UID = 0
/**
 * What Python runs first: it says, with a word of this run, that the sandbox started, then runs
 * the script. A run that ends without that word never ran: its container did not start.
 */
const LAUNCHER =
  "import runpy, sys; print(sys.argv[2], flush=True); runpy.run_path(sys.argv[1], run_name='__main__')"

/** A name of a file given or kept: inside the work folder, never above it. */
function safeName(name: string): string {
  const parts = name.replaceAll('\\', '/').split('/')
  if (name === '' || parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw new DomainError('fence_unavailable')
  }
  return parts.join(sep)
}

/**
 * The OCI configuration of one run: a read-only root, the work folder the only place it writes,
 * a user that is not root, no capability, its own namespaces with no network, the memory capped.
 */
export function bundleConfig(
  config: RunscConfig,
  work: string,
  limits: CalculationLimits,
  started = '',
) {
  return {
    ociVersion: OCI_VERSION,
    process: {
      terminal: false,
      user: config.user,
      args: [config.python, '-c', LAUNCHER, `${WORK_MOUNT}/${SCRIPT_FILE}`, started],
      env: ['PATH=/usr/local/bin:/usr/bin:/bin', 'HOME=/work', 'LANG=C.UTF-8'],
      cwd: WORK_MOUNT,
      capabilities: { bounding: [], effective: [], permitted: [] },
      noNewPrivileges: true,
      rlimits: [
        {
          type: 'RLIMIT_AS',
          hard: limits.memoryMb * BYTES_PER_MB,
          soft: limits.memoryMb * BYTES_PER_MB,
        },
        { type: 'RLIMIT_FSIZE', hard: limits.fileBytes, soft: limits.fileBytes },
      ],
    },
    root: { path: config.rootfs, readonly: true },
    hostname: 'calcolo',
    mounts: [
      { destination: '/proc', type: 'proc', source: 'proc' },
      {
        destination: '/tmp',
        type: 'tmpfs',
        source: 'tmpfs',
        options: ['nosuid', 'nodev', 'size=16m'],
      },
      {
        destination: WORK_MOUNT,
        type: 'bind',
        source: work,
        options: ['rbind', 'rw', 'nosuid', 'nodev'],
      },
    ],
    linux: {
      namespaces: ['pid', 'ipc', 'uts', 'mount', 'network'].map((type) => ({ type })),
      resources: { memory: { limit: limits.memoryMb * BYTES_PER_MB } },
    },
  }
}

/** The arguments of runsc for one run: no network at all, its state apart from any other run. */
export const runscArguments = (state: string, bundle: string, id: string): string[] => [
  '--network=none',
  `--root=${state}`,
  'run',
  `--bundle=${bundle}`,
  id,
]

async function filesUnder(folder: string): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) found.push(relative(folder, join(entry.parentPath, entry.name)))
  }
  return found
}

/**
 * The sandbox of the server, on the model of arvel-sandbox: one gVisor container for each run,
 * started by the worker, with the files it gives and nothing else. What the script leaves in its
 * folder comes back, within the limits; the folder goes at the end, whatever happened.
 */
export function createRunscCalculator(config: RunscConfig): Calculator {
  return {
    async run({ script, files, limits }) {
      const base = await mkdtemp(join(config.workRoot, 'calcolo-'))
      const work = join(base, 'work')
      const bundle = join(base, 'bundle')
      const state = join(base, 'state')
      try {
        await Promise.all([mkdir(work), mkdir(bundle), mkdir(state)])
        for (const [name, bytes] of files) {
          const path = join(work, safeName(name))
          await mkdir(dirname(path), { recursive: true })
          await writeFile(path, bytes)
        }
        await writeFile(join(work, SCRIPT_FILE), script)
        await handOver(work, config.user)
        const id = `octo-${randomUUID()}`
        const started = `octo-started-${randomUUID()}`
        await writeFile(
          join(bundle, 'config.json'),
          JSON.stringify(bundleConfig(config, work, limits, started)),
        )
        const removed = () => removeContainer(config.runsc, state, id)
        const { said: told, exit } = await runContainer(
          config.runsc,
          runscArguments(state, bundle, id),
          limits,
          removed,
        ).finally(removed)
        // Nothing is read from the folder while something of the run could still change it.
        if (!(await noContainerLeft(config.runsc, state))) {
          throw new DomainError('fence_unavailable')
        }
        const said = withoutStart(told, started)
        if (exit.kind !== 'done') return { said: said ?? told, files: new Map(), exit }
        if (said === null) throw new DomainError('fence_unavailable')
        const listed = await regularFiles(work, limits.fileBytes)
        if (listed === null) {
          return { said, files: new Map(), exit: { kind: 'limit', limit: 'files' } }
        }
        return {
          said,
          files: new Map(listed.map(([name, bytes]) => [name.split(sep).join('/'), bytes])),
          exit,
        }
      } finally {
        await unmount(config.umount ?? 'umount', join(state, NULL_NETNS))
        await rm(base, { recursive: true, force: true })
      }
    },
  }
}

/**
 * The work folder and what Octo laid in it, given to the user the script runs as: it writes there
 * and nowhere else. Only a worker that runs as root can give it; any other keeps it as it is.
 */
async function handOver(work: string, user: RunscConfig['user']): Promise<void> {
  if (process.getuid?.() !== ROOT_UID) return
  await chown(work, user.uid, user.gid)
  for (const entry of await readdir(work, { withFileTypes: true, recursive: true })) {
    await chown(join(entry.parentPath, entry.name), user.uid, user.gid)
  }
}

/** What the run said without the word of its start; null when it never started. */
function withoutStart(said: string, started: string): string | null {
  const line = `${started}\n`
  const at = said.indexOf(line)
  return at === -1 ? null : said.slice(0, at) + said.slice(at + line.length)
}

/** Takes a mount off; nothing happens when there is none. */
function unmount(command: string, path: string): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn(command, [path], { stdio: 'ignore', windowsHide: true })
    child.on('error', () => resolve())
    child.on('close', () => resolve())
  })
}

/**
 * What the script left: regular files only, each opened without following a link, so a link it
 * made to a file of the worker is never read. Null when together they pass the bytes allowed,
 * found before reading them.
 */
async function regularFiles(
  work: string,
  allowed: number,
): Promise<Array<[string, Uint8Array]> | null> {
  const names = (await filesUnder(work)).filter((name) => name !== SCRIPT_FILE)
  const found: Array<[string, Uint8Array]> = []
  let left = allowed
  for (const name of names) {
    const read = await readRegular(join(work, name), left)
    if (read === TOO_BIG) return null
    if (read) {
      found.push([name, read])
      left -= read.length
    }
  }
  return found
}

const TOO_BIG = Symbol('too big')

async function readRegular(
  path: string,
  allowed: number,
): Promise<Uint8Array | null | typeof TOO_BIG> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null)
  if (!handle) return null
  try {
    const found = await handle.stat()
    if (!found.isFile()) return null
    return found.size > allowed ? TOO_BIG : await handle.readFile()
  } finally {
    await handle.close()
  }
}

/** Runs the container, cut at the time and at the output allowed: it never outlives the run. */
function runContainer(
  command: string,
  args: string[],
  limits: CalculationLimits,
  remove: () => Promise<void>,
): Promise<{ said: string; exit: CalculationExit }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let said = ''
    let passed: 'time' | 'output' | null = null
    // Killing runsc is not enough: the container is removed, with whatever still runs in it.
    const stop = (limit: 'time' | 'output') => {
      passed ??= limit
      child.kill('SIGKILL')
      void remove()
    }
    const timer = setTimeout(() => stop('time'), limits.timeoutMs)
    const take = (chunk: Buffer) => {
      said += chunk.toString('utf8')
      if (Buffer.byteLength(said) > limits.outputBytes) {
        said = said.slice(0, limits.outputBytes)
        stop('output')
      }
    }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer)
      reject(error.code === 'ENOENT' ? new DomainError('fence_unavailable') : error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (passed !== null) return resolve({ said, exit: { kind: 'limit', limit: passed } })
      if (code === KILLED_BY_KERNEL || /MemoryError/.test(said)) {
        return resolve({ said, exit: { kind: 'limit', limit: 'memory' } })
      }
      resolve({ said, exit: { kind: 'done', code: code ?? -1 } })
    })
  })
}

/** Removes a container whatever its state: nothing of a run outlives it. */
function removeContainer(command: string, state: string, id: string): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn(command, [`--root=${state}`, 'delete', '--force', id], {
      stdio: 'ignore',
      windowsHide: true,
    })
    child.on('error', () => resolve())
    child.on('close', () => resolve())
  })
}

/** True when the state root of the run knows no container any more: the run is over for good. */
function noContainerLeft(command: string, state: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, [`--root=${state}`, 'list', '--quiet'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    let listed = ''
    child.stdout.on('data', (chunk: Buffer) => {
      listed += chunk.toString('utf8')
    })
    child.on('error', () => resolve(false))
    child.on('close', (code) => resolve(code === 0 && listed.trim() === ''))
  })
}

/** The calculator of a server whose sandbox is not proven: every calculation is refused. */
export function createRefusingCalculator(): Calculator {
  return {
    async run() {
      throw new DomainError('fence_unavailable')
    },
  }
}
