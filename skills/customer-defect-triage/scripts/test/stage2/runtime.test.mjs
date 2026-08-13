import { expect, it } from 'vitest'
import { stage2DomainHandlers } from '../../lib/stage2/runtime.mjs'

it('fails an injected real-E2 command on the canonical path contract', async () => {
  const handler = stage2DomainHandlers({ canonicalRoot: '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage',
    currentCommit: () => 'a'.repeat(40),
    amendmentDescriptor: async () => ({ schemaVersion: 'test', authority: {} }) })['prepare-real-observation-capture']
  const result = await handler(['--source-manifest', '/safe/source.json', '--exact-commit', 'a'.repeat(40), '--output-dir', '/safe/E2'])
  expect(result.exitCode).toBe(3)
  expect(result.stderr).toBe('REAL_E2_CANONICAL_PATH_REQUIRED\n')
  expect(result.stderr).not.toContain('REAL_E2_AMENDMENT_AUTHORITY_REQUIRED')
})
