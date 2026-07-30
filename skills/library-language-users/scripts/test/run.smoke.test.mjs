// skills/library-language-users/scripts/test/run.smoke.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const RUN = join(SCRIPTS_DIR, 'run.mjs')

describe('run.mjs main guard', () => {
  it('exits 1 with a reminder when required env vars are missing', () => {
    const res = spawnSync(process.execPath, [RUN], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
      env: { PATH: process.env.PATH }, // no LIB_* vars
    })
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/Missing required env vars/)
  })
})
