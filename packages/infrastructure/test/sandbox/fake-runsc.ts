#!/usr/bin/env node
// A stand-in for runsc in the tests of the adapter: it reads the bundle as runsc would and runs
// its process on this computer, with the work folder where the bundle mounts it. It isolates
// NOTHING: it proves how the adapter prepares, cuts and collects a run, never the sandbox.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Mount = { destination: string; source: string }
const root = process.argv.find((arg) => arg.startsWith('--root='))?.slice('--root='.length) ?? ''
const id = process.argv.at(-1) ?? ''
// `delete --force <id>`: what still runs of that container is killed, as runsc does.
if (process.argv.includes('delete')) {
  try {
    process.kill(Number(readFileSync(join(root, `${id}.pid`), 'utf8')), 'SIGKILL')
  } catch {}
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
const [, script] = config.process.args
const child = spawn('python3', [local(script ?? '')], {
  cwd: local(config.process.cwd),
  stdio: 'inherit',
})
writeFileSync(join(root, `${id}.pid`), String(child.pid))
child.on('close', (code) => process.exit(code ?? 1))
