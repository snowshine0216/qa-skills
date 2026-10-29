import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const execute = promisify(execFile)
const replay = fileURLToPath(new URL('./fixtures/alignment-timezone.mjs', import.meta.url))

it.each(['UTC', 'Asia/Shanghai'])('uses explicit Shanghai calendar boundaries under TZ=%s', async timezone => {
  const { stdout } = await execute(process.execPath, [replay], {
    timeout: NODE_TIMEOUT_MS, env: { ...process.env, TZ: timezone },
  })
  expect(JSON.parse(stdout)).toMatchObject({ start: '2026-10-26T16:00:00.000Z',
    end: '2026-10-27T16:00:00.000Z', timeZone: 'Asia/Shanghai' })
})
