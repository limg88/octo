#!/usr/bin/env node
// A stand-in for runsc in the tests of the adapter: it reads the bundle as runsc would and runs
// its process on this computer, with the work folder where the bundle mounts it. It isolates
// NOTHING: it proves how the adapter prepares, cuts and collects a run, never the sandbox.
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Mount = { destination: string; source: string }
const root = process.argv.find((arg) => arg.startsWith('--root='))?.slice('--root='.length) ?? ''
const id = process.argv.at(-1) ?? ''
// `list --quiet`: the containers this state root still knows, one id a line.
if (process.argv.includes('list')) {
  for (const name of readdirSync(root)) {
    if (name.endsWith('.pid')) process.stdout.write(`${name.slice(0, -'.pid'.length)}\n`)
  }
  process.exit(0)
}
// `delete --force <id>`: what still runs of that container is killed and the container goes, as
// runsc does; OCTO_FAKE_RUNSC_DELETE_FAILS makes it fail and leave the container there.
if (process.argv.includes('delete')) {
  if (process.env.OCTO_FAKE_RUNSC_DELETE_FAILS) process.exit(1)
  const pidFile = join(root, `${id}.pid`)
  try {
    process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL')
  } catch {}
  rmSync(pidFile, { force: true })
  process.exit(0)
}
const bundle = process.argv.find((arg) => arg.startsWith('--bundle='))?.slice('--bundle='.length)
if (!bundle) process.exit(2)
const config = JSON.parse(readFileSync(join(bundle, 'config.json'), 'utf8')) as {
  process: { args: string[]; cwd: string }
  mounts: Mount[]
}
const work = config.mounts.find(({ destination }) => destination === '/work')?.source ?? ''
const local = (path: string) =>
  path.startsWith('/work') ? `${work}${path.slice('/work'.length)}` : path
// OCTO_FAKE_RUNSC_START_FAILS: the container never starts, as runsc says when it cannot.
if (process.env.OCTO_FAKE_RUNSC_START_FAILS) {
  process.stderr.write('running container: creating container: cannot set up cgroup\n')
  process.exit(128)
}
const [, ...args] = config.process.args
const child = spawn('python3', args.map(local), {
  cwd: local(config.process.cwd),
  stdio: 'inherit',
})
writeFileSync(join(root, `${id}.pid`), String(child.pid))
child.on('close', (code) => process.exit(code ?? 1))
