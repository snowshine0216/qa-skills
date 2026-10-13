import { expect, test } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { scenario, draftInput, review } from '../../../../../lib/q4-workflow/tests/communication/fixtures/bundle.mjs'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const bin = fileURLToPath(new URL('../../../../../bin/qa-skills', import.meta.url))
const entry = fileURLToPath(new URL('../../run.mjs', import.meta.url))
function bundle(root, name, value) {
  const directory = join(root, 'inputs'); mkdirSync(directory, { recursive: true })
  const path = join(directory, name+'.json'); writeFileSync(path, JSON.stringify(value)); return path
}
function resultOf(result) {
  return { exit: result.status, data: result.stdout ? JSON.parse(result.stdout.trim().split('\n').at(-1)) : null }
}
function childEnvironment(root) {
  const file = join(root, 'prohibited-transport.mjs')
  writeFileSync(file, "globalThis.fetch = async () => { throw new Error('PROHIBITED_TRANSPORT') }\n")
  return { ...process.env, QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1',
    NODE_OPTIONS: [process.env.NODE_OPTIONS, '--import='+pathToFileURL(file).href].filter(Boolean).join(' ') }
}
function invoke(root, operation, flags = []) {
  return resultOf(spawnSync(process.execPath, [entry, operation, ...flags, '--fixture-root', root],
    { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: childEnvironment(root) })
  )
}
function dispatch(root, operation, flags = []) {
  return resultOf(spawnSync('bash', [bin, 'run', 'risk-communication', operation, ...flags, '--fixture-root', root],
    { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
      env: childEnvironment(root) }))
}
// Two Bash bounds + three Node bounds + 5000ms setup headroom = 185000ms.
test('real dispatcher discovers the skill and fresh outside-cwd processes draft, review and read history', async () => {
  const state = await scenario()
  try {
    const listed = spawnSync('bash', [bin, 'list'], { cwd: state.root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1' } })
    expect(listed.status).toBe(0); expect(listed.stdout).toContain('risk-communication')
    const drafted = dispatch(state.root, 'draft', ['--input', bundle(state.root, 'draft', draftInput(state.concern))])
    expect(drafted).toMatchObject({ exit: 0, data: { review: { state: 'pending' }, save: { verified: true } } })
    const accepted = invoke(state.root, 'review', ['--input', bundle(state.root, 'review', review(drafted.data))])
    expect(accepted).toMatchObject({ exit: 0, data: { review: { state: 'accepted' }, communication: { delivery: { state: 'unknown' } } } })
    const historical = invoke(state.root, 'read', ['--id', drafted.data.id, '--revision', drafted.data.headRevisionId])
    expect(historical).toMatchObject({ exit: 0, data: { review: { state: 'pending' }, digest: drafted.data.digest } })
    expect(invoke(state.root, 'read', ['--id', drafted.data.id]).data.review.state).toBe('accepted')
  } finally { state.dispose() }
}, 185000)

// Four Node bounds + 5000ms setup headroom = 85000ms.
test('public CLI preserves usage, input and persistence exit meanings', async () => {
  const state = await scenario()
  try {
    expect(invoke(state.root, 'send')).toMatchObject({ exit: 1, data: { error: 'INVALID_USAGE' } })
    expect(invoke(state.root, 'draft', ['--input', join(state.root, 'missing.json')])).toMatchObject({ exit: 2, data: { error: 'INPUT_UNAVAILABLE' } })
    const malformed = bundle(state.root, 'malformed', draftInput(state.concern)); writeFileSync(malformed, '{')
    expect(invoke(state.root, 'draft', ['--input', malformed])).toMatchObject({ exit: 1, data: { error: 'INVALID_INPUT' } })
    expect(invoke(state.root, 'read', ['--id', 'draft-11', '--id', 'draft-11'])).toMatchObject({ exit: 1 })
  } finally { state.dispose() }
}, 85000)
