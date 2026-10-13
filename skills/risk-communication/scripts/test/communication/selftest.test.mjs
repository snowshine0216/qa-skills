import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const bin = fileURLToPath(new URL('../../../../../bin/qa-skills', import.meta.url))
// One Bash bound + 5000ms setup headroom = 65000ms.
test('self-test exercises isolated public decisions and discloses synthetic-only proof', () => {
  const result = spawnSync('bash', [bin, 'run', 'risk-communication', 'self-test'],
    { cwd: fileURLToPath(new URL('../../../../../', import.meta.url)), encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1' } })
  expect(result.status).toBe(0)
  const data = JSON.parse(result.stdout.trim().split('\n').at(-1))
  expect(data).toMatchObject({ exitCode: 0, syntheticOnly: true,
    checks: { draftPending: true, acknowledgmentNotDelivery: true, exactContainment: true, contradictionReopens: true } })
  expect(data.gaps).toContain('Actual human communication and principal access unverified')
}, 65000)
