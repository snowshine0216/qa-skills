import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'

const script = fileURLToPath(new URL('../../run.sh', import.meta.url))
test('actual shell entry returns dependency exit 2 when the isolated PATH and nvm root contain no Node runtime', async () => {
  const f = await setup()
  try {
    const result = spawnSync('/bin/bash', [script, 'start', '--input', '/unused-request'], { cwd: f.root,
      encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, PATH: '/usr/bin:/bin', NVM_DIR: f.root } })
    expect(result.status, result.stderr).toBe(2)
    expect(JSON.parse(result.stdout.trim())).toMatchObject({ exitCode: 2, error: 'NODE_DEPENDENCY_MISSING', save: { verified: false } })
    expect(await f.store.read('weekly-fixture')).toBeNull()
  } finally { f.cleanup() }
}, 65000)
