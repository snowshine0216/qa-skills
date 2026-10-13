import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS, BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { request, setup } from '../../../../../lib/q4-workflow/tests/readiness/workflow/fixtures/register.mjs'

const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const entry = join(repository, 'skills/workflow-readiness/scripts/run.mjs')
const bin = join(repository, 'bin/qa-skills')
test('manual record and fresh process outside cwd read retained prerequisites without operational activation', () => {
  const deps = setup()
  try {
    const input = join(deps.root, 'input.json'); writeFileSync(input, JSON.stringify(request()))
    const saved = spawnSync(process.execPath, [entry, 'record', '--input', input, '--fixture-root', join(deps.root, 'store')],
      { cwd: repository, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(saved.status).toBe(0)
    writeFileSync(input, JSON.stringify({ id: 'readiness-fixture' }))
    const read = spawnSync(process.execPath, [entry, 'read', '--input', input, '--fixture-root', join(deps.root, 'store')],
      { cwd: deps.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(read.status).toBe(0)
    expect(JSON.parse(read.stdout)).toMatchObject({ mode: 'offline', hypothetical: true, operationalProof: false, snapshot: request().append.payload })
  } finally { deps.cleanup() }
}, 2 * NODE_TIMEOUT_MS + 5000)
test('linked skill discovery and self-test work outside cwd', () => {
  const deps = setup()
  try {
    const child = spawnSync('bash', [bin, 'run', 'workflow-readiness', '--self-test'],
      { cwd: deps.root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' } })
    expect(child.status).toBe(0)
    const result = JSON.parse(child.stdout.split('\n').find(line => line.startsWith('{')))
    expect(result).toMatchObject({ exitCode: 0, loaded: true, mode: 'offline', operationalProof: false })
  } finally { deps.cleanup() }
}, BASH_TIMEOUT_MS + 5000)
