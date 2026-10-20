import { expect, it } from 'vitest'
import { formatVerificationEvidence } from '../../lib/run-reporting/verificationEvidence.mjs'

it('shows frozen prose and current replay credit while retaining historical PASS evidence', async () => {
  const { proseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const ctx = proseFixture()
  const check = ctx.coverageManifest.checks[0]
  const output = formatVerificationEvidence([{ scenario_id: check.unit_id, status: 'pass', check_results: [{ check_id: check.check_id, status: 'pass', evidence: 'Observed panel' }] }], [{ ...check, status: 'pass', credit_status: 'pending', presentation_compatibility: 'unknown' }], ctx)
  expect(output).toContain('Open Sort; the Sort panel appears.')
  expect(output).toContain('current credit: pending')
  expect(output).not.toContain(check.check_id)
})

it('preserves legacy own-result evidence precedence without presentation context', () => {
  const own = { check_id: 'legacy-id', action: 'Own action', expected: 'Own oracle', status: 'pass', evidence: 'Own observed evidence' }
  const other = { ...own, action: 'Other action', evidence: 'Other evidence', unit_id: 'scenario-01' }
  const output = formatVerificationEvidence([{ scenario_id: 'scenario-01', status: 'pass', check_results: [own] }], [other])
  expect(output).toContain('Own observed evidence')
  expect(output).not.toContain('Other evidence')
})
