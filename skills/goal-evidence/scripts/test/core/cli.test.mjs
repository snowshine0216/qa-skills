import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS, BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup, request, names } from '../../../../../lib/q4-workflow/tests/goals/fixtures/inventory.mjs'
import { domainSnapshot } from '../../../../../lib/q4-workflow/tests/goals/fixtures/measures.mjs'

const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const entrypoint = join(repository, 'skills/goal-evidence/scripts/run.mjs')
const bin = join(repository, 'bin/qa-skills')

test('fresh manual import in repository and detail outside cwd retain the exact saved six-goal declaration', () => {
  const { root, cleanup } = setup()
  try {
    mkdirSync(join(root, 'inputs')); const input = join(root, 'inputs/request.json')
    writeFileSync(input, JSON.stringify(request(domainSnapshot())))
    const imported = spawnSync(process.execPath, [entrypoint, 'import', '--input', input, '--fixture-root', join(root, 'cli-store')],
      { cwd: repository, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(imported.status).toBe(0)
    expect(JSON.parse(imported.stdout)).toMatchObject({ status: 'imported', save: { verified: true } })
    const read = join(root, 'inputs/read.json'); writeFileSync(read, JSON.stringify({ id: 'goals-fixture' }))
    const detail = spawnSync(process.execPath, [entrypoint, 'detail', '--input', read, '--fixture-root', join(root, 'cli-store')],
      { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(detail.status).toBe(0)
    expect(JSON.parse(detail.stdout).goals.map(goal => goal.name)).toEqual(names)
    expect(JSON.parse(detail.stdout)).toMatchObject({ review: { state: 'pending' }, attainment: { state: 'not-evaluated' } })
  } finally { cleanup() }
}, 2 * NODE_TIMEOUT_MS + 5000)

test('new linked skill is discovered and self-tests from outside cwd without installation', () => {
  const { root, cleanup } = setup()
  try {
    const child = spawnSync('bash', [bin, 'run', 'goal-evidence', '--self-test'],
      { cwd: root, encoding: 'utf8', env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' }, timeout: BASH_TIMEOUT_MS })
    expect(child.status).toBe(0)
    const results = child.stdout.split('\n').filter(line => line.startsWith('{'))
    expect(results).toHaveLength(1)
    expect(JSON.parse(results[0])).toMatchObject({ loaded: true, exitCode: 0, goals: names })
  } finally { cleanup() }
}, BASH_TIMEOUT_MS + 5000)
