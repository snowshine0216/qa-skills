import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { it, expect } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const execute = promisify(execFile)
const replay = fileURLToPath(new URL('./fixtures/alignment-timezone.mjs', import.meta.url))

it.each(['UTC', 'Asia/Shanghai'])('requires explicit timezone for frozen details under TZ=%s', async timezone => {
  const { stdout } = await execute(process.execPath, [replay], { timeout: NODE_TIMEOUT_MS, env: { ...process.env, TZ: timezone } })
  const result = JSON.parse(stdout)
  expect(result.intake).toMatchObject({ accepted: 1, rejected: [] })
  expect(result.keys).toEqual(['OFFSET', 'COMPACT-OFFSET', 'UTC'])
  expect(result.detail).toContain('Frozen report details unavailable')
  expect(result.failed).toBe('1')
})
