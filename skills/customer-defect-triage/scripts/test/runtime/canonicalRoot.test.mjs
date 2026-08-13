import { describe, expect, it, vi } from 'vitest'
import { runCli, runtimeFor } from '../../cli.mjs'
import { CANONICAL_REPOSITORY_ROOT, CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT } from '../../lib/runtime/canonicalRoot.mjs'
import { CANONICAL_ROOT } from '../../lib/realEvidence/constants.mjs'
import { createProductionRealEvidenceAdapters } from '../../lib/realEvidence/adapters/index.mjs'

vi.mock('../../lib/realEvidence/adapters/index.mjs', () => ({
  createProductionRealEvidenceAdapters: vi.fn(() => ({ loadDurableRecord: vi.fn() })),
}))

describe('customer-defect-triage canonical root', () => {
  it('uses the primary checkout for every default output boundary', () => {
    expect(CANONICAL_REPOSITORY_ROOT).toBe('/Users/xuyin/Documents/Repository/qa-skills')
    expect(CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT).toBe(`${CANONICAL_REPOSITORY_ROOT}/output/customer-defect-triage`)
    expect(CANONICAL_ROOT).toBe(CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT)
    expect(runtimeFor({}).home()).toBe(CANONICAL_REPOSITORY_ROOT)
  })

  it('retains explicit fixture injection without a legacy fallback', () => {
    expect(runtimeFor({ home: () => '/fixture' }).home()).toBe('/fixture')
  })

  it('builds the default durable loader with the active v7 attempt version', async () => {
    vi.clearAllMocks()
    await runtimeFor({ canonicalRoot: '/canonical' }).loadDurableRecord({ stream: 'trace', manifest: { attemptId: 'attempt-aaaaaaaaaaaaaaaa' } })
    expect(createProductionRealEvidenceAdapters).toHaveBeenCalledWith({ canonicalRoot: '/canonical', attemptVersion: 'v7' })
  })

  it('keeps authenticated outer adapters available to every real E2 command', async () => {
    const loadDurableRecord = vi.fn(), verifyDispatchAuthority = vi.fn(), canonicalRoot = '/wrong'
    expect(runtimeFor({ canonicalRoot, loadDurableRecord, verifyDispatchAuthority }))
      .toMatchObject({ canonicalRoot, loadDurableRecord, verifyDispatchAuthority })
    const commands = [
      ['prepare-real-observation-capture', '--source-manifest', '/wrong/source.json', '--exact-commit', 'a'.repeat(40), '--output-dir', '/wrong/E2'],
      ['resume-real-observation-capture', '--manifest', '/wrong/manifest.json', '--dispatch-receipt', '/wrong/dispatch.json', '--result', '/wrong/result.json', '--output-dir', '/wrong/E2'],
      ['verify-real-spawn-resume', '--evidence-dir', '/wrong/E2', '--expected-commit', 'a'.repeat(40), '--output', '/wrong/verification.json'],
      ['review-real-spawn-resume', '--evidence-dir', '/wrong/E2', '--verification', '/wrong/verification.json', '--approved-by', 'xuyin', '--output', '/wrong/approval.json'],
    ]
    const deps = { amendmentDescriptor: async () => ({ schemaVersion: 'test', authority: {} }), loadDurableRecord, verifyDispatchAuthority }
    for (const args of commands) expect(await runCli(args, deps))
      .toEqual({ exitCode: 3, stdout: '', stderr: 'REAL_E2_CANONICAL_PATH_REQUIRED\n' })
  })
})
