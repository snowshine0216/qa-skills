import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const RUN_SH = resolve(import.meta.dirname, '..', 'run.sh')

describe('run.sh unit-commit verb forwarding', () => {
  for (const verb of ['mark-scenario-dispatched', 'write-meta']) {
    it(`forwards ${verb} to runStage.mjs`, { timeout: 65000 }, () => {
      const result = spawnSync('bash', [RUN_SH, verb], {
        encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
      })
      const output = `${result.stdout}${result.stderr}`

      expect(result.status).toBe(1)
      expect(output).toContain('Usage: runStage.mjs')
      expect(output).not.toContain('Unexpected argument')
    })
  }
})
