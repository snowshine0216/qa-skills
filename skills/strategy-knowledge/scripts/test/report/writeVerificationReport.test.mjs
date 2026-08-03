import { describe, expect, it } from 'vitest'
import { buildVerificationReport, verifyReport } from '../../lib/report/verificationReport.mjs'

const input = {
  release: '26.08',
  syncFirst: { run_id: 'run-1', snapshot_id: 'sha256:source', status: 'complete', counts: { frozen_discovered: 1, terminally_accounted: 1, mirrored: 1, unresolved_failures: 0 }, attachments: { total: 1, eligible_xmind: 1, converted: 1, repaired: 0, waived: 0, unresolved_xmind: 0 } },
  syncSecond: { run_id: 'run-2', snapshot_id: 'sha256:source', counts: { writes: 0, downloads: 0 } },
  inventory: { source_snapshot: 'sha256:source', pages: [{ page_id: '1', title: 'BCIN-8194 Document test', classification: 'feature-qa-plan', attachment_status: { total: 1, xmind: 1, converted: 1, unresolved: 0 }, knowledge_disposition: 'staged', product_objects: ['document'] }] },
  evaluation: { passed: true, suites: [{ suite: 'phase0', summary: { passed: 1, failed: 0 } }, { suite: 'phase45', summary: { passed: 1, failed: 0 } }, { suite: 'golden', summary: { passed: 5, failed: 0 } }], mutations: [{ mutation_detected: true }], network_attempts: [] },
  documentation: { valid: true, checked_contracts: 1, broken_links: [] },
  rollback: { valid: true, immutable: true, unchanged: true },
  dashboard: { valid: true, counts: { artifacts: 1 } },
  accessibility: { valid: true, serious: 0, critical: 0 },
  stageDecisions: Array.from({ length: 9 }, (_, stage) => ({ stage, decision: 'PASS', path: `stage-${stage}.md` })),
  evidenceDigests: [{ path: 'sync-first.json', sha256: 'abc' }],
}

describe('verification report', () => {
  it('renders all ten required sections and permits PASS only for closed gates', () => {
    const report = buildVerificationReport(input)
    expect(verifyReport(report)).toEqual({ valid: true, conclusion: 'PASS', missing_sections: [] })
    expect(report).toContain('P0-document-object')
    expect(report).toContain('run-1')
    expect(report).toContain('run-2')
    expect(report).toContain('candidate / unscored')
  })

  it('forces FAIL when an XMind remains unresolved', () => {
    const report = buildVerificationReport({ ...input, syncFirst: { ...input.syncFirst, attachments: { ...input.syncFirst.attachments, unresolved_xmind: 1 } } })
    expect(verifyReport(report).conclusion).toBe('FAIL')
  })
})
