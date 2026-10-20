import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

it('never accepts mixed shards when a real publisher completes between shard reads', () => {
  const { QA_SKILLS_MAIN_ROOT: unused, ...env } = process.env
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/checkpointReaderRace.mjs', import.meta.url))], { encoding: 'utf8', env, timeout: NODE_TIMEOUT_MS })
  expect(child.status, child.stderr).toBe(0)
  const outcome = JSON.parse(child.stdout)
  expect(outcome.publicationFinished).toBe(true)
  expect(outcome.freshRows).toEqual(['Generation B setup.', 'Generation B setup.'])
  if (outcome.rows) expect(new Set(outcome.rows).size).toBe(1)
  else expect(['CHECKPOINT_GENERATION_STALE', 'CHECKPOINT_RECOVERY_REQUIRED']).toContain(outcome.errorCode)
})
