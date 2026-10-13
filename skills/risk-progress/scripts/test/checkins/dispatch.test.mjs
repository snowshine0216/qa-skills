import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const entry = fileURLToPath(new URL('../../run.mjs', import.meta.url))
const bin = fileURLToPath(new URL('../../../../../bin/qa-skills', import.meta.url))
const repo = fileURLToPath(new URL('../../../../../', import.meta.url))

test('real bin dispatches checkin read with remaining arguments and a typed missing-record result outside repository cwd', { timeout: BASH_TIMEOUT_MS + 5000 }, () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'checkin-dispatch-'))
  try {
    const child = spawnSync('bash', [bin, 'run', 'risk-progress', 'checkin', 'read', '--id', 'missing-checkin', '--fixture-root', root],
      { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' } })
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(1)
    const json = child.stdout.trim().split('\n').filter(line => line.startsWith('{'))
    expect(json).toHaveLength(1)
    expect(JSON.parse(json[0])).toMatchObject({ exitCode: 1, error: 'RECORD_NOT_FOUND' })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('default command preserves all original arguments and the existing public manual dependency boundary', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
  const help = spawnSync(process.execPath, [entry, '--self-test'], { cwd: repo, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(help.status).toBe(0)
  expect(JSON.parse(help.stdout)).toMatchObject({ manual: true, selfTest: { status: 'passed' }, operations: ['concern', 'progress', 'review', 'correction', 'read', 'project'] })
  const allArgs = spawnSync(process.execPath, [entry, '--self-test', '--unsupported'], { cwd: repo, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(allArgs.status).toBe(1)
  expect(JSON.parse(allArgs.stdout)).toMatchObject({ error: 'INVALID_USAGE' })
})
