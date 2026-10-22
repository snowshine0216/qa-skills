import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
const childPath = fileURLToPath(new URL('./namedLockGateCrashStages.child.mjs', import.meta.url))
export function childAt(stage, lock) {
  const child = spawn(process.execPath, [childPath, stage, lock], {
    stdio: ['pipe', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS,
  })
  const state = { output: '', errors: '' }
  child.stdout.on('data', (chunk) => { state.output += chunk })
  child.stderr.on('data', (chunk) => { state.errors += chunk })
  const exit = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })))
  const line = (expected) => new Promise((resolve, reject) => {
    if (state.output.includes(expected)) { resolve(); return }
    const data = () => {
      if (state.output.includes(expected)) { child.stdout.off('data', data); resolve() }
    }
    child.stdout.on('data', data)
    child.once('exit', () => {
      child.stdout.off('data', data)
      if (!state.output.includes(expected)) reject(new Error(`child exited before ${expected}: ${state.errors}`))
    })
    child.once('error', reject)
  })
  return { child, state, exit, line }
}
export async function killChild(probe) {
  if (probe.child.exitCode === null && probe.child.signalCode === null) probe.child.kill('SIGKILL')
  return probe.exit
}
