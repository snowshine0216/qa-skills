import { expect, it } from 'vitest'
import { stage2DomainHandlers } from '../../lib/stage2/runtime.mjs'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

it('loads amendment authority before failing an uninjected real-E2 command', { timeout: BASH_TIMEOUT_MS }, async () => {
  const handler = stage2DomainHandlers({ canonicalRoot: '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage',
    currentCommit: () => 'a'.repeat(40) })['prepare-real-observation-capture']
  const result = await handler(['--source-manifest', '/safe/source.json', '--exact-commit', 'a'.repeat(40), '--output-dir', '/safe/E2'])
  expect(result.exitCode).toBe(3)
  expect(result.stderr).not.toContain('REAL_E2_AMENDMENT_AUTHORITY_REQUIRED')
})
