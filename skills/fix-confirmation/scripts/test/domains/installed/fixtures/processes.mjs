import { spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'

export function invoke(f, argv, input, { exit = 0, direct = false } = {}) {
  const path = join(f.outside, 'input.json')
  if (input !== undefined) writeFileSync(path, JSON.stringify(input))
  const fixtureRoot = ['goal-evidence', 'weekly-alignment', 'monthly-scorecard', 'risk-communication', 'workflow-readiness'].includes(argv[0]) ? join(f.state, 'records') : f.state
  const args = [...argv, ...(input !== undefined ? ['--input', path] : []), '--fixture-root', fixtureRoot]
  const command = direct ? process.execPath : 'bash'
  const executable = join(f.installed, direct ? argv[0] : 'bin/qa-skills')
  const rest = direct ? args.slice(1) : ['run', ...args]
  const env = { ...process.env, CI: '1', QA_SKILLS_QUIET: '1', QA_SKILLS_TELEMETRY: 'off' }
  delete env.NODE_PATH; delete env.QA_SKILLS_HOME
  const child = spawnSync(command, [executable, ...rest], { cwd: f.outside, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  f.record?.({ argv: [command, executable, ...rest], cwd: f.outside, exit: child.status, stdout: child.stdout, stderr: child.stderr, input })
  if (child.status !== exit) throw new Error(JSON.stringify({ argv: [command, executable, ...rest], exit: child.status, stdout: child.stdout, stderr: child.stderr, input }))
  const parsed = JSON.parse(child.stdout.trim().split('\n').at(-1) || '{}')
  const receipt = { argv: [command, executable, ...rest], cwd: f.outside, exit: child.status,
    input, result: parsed, stdout: child.stdout, stderr: child.stderr }
  if (child.status !== exit) throw Object.assign(new Error(JSON.stringify(receipt)), { receipt })
  return { ...parsed, commandReceipt: receipt }
}
export const dispatch = (f, skill, operation, input, options) => invoke(f, [skill, ...operation], input, options)
export const direct = (f, script, operation, input, options) => invoke(f, [script, ...operation], input, { ...options, direct: true })
export const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
export function api(f, request, exit = 0) {
  const inputPath = join(f.outside, 'api-input.json'); writeFileSync(inputPath, JSON.stringify(request))
  const worker = join(f.installed, 'skills/fix-confirmation/scripts/test/domains/installed/fixtures/api-worker.mjs')
  const child = spawnSync(process.execPath, [worker, f.installed, f.state, inputPath], { cwd: f.outside,
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, NODE_PATH: '', QA_SKILLS_TELEMETRY: 'off' } })
  const result = JSON.parse(child.stdout.trim().split('\n').at(-1) || '{}')
  const commandReceipt = { argv: [process.execPath, worker, f.installed, f.state, inputPath], cwd: f.outside,
    input: request, exit: child.status, result, stderr: child.stderr }
  f.record?.(commandReceipt)
  if (child.status !== exit) throw new Error(JSON.stringify(commandReceipt))
  return { ...result, commandReceipt }
}
