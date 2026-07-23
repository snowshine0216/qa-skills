import { describe, it, expect } from 'vitest'
// Task 16: moved out of runStage.mjs into progressApprovalStage.mjs along with
// the rest of the user_plan_approval stage's manifest-building logic (see
// progressApprovalStage.mjs's module doc comment).
import { buildUserApprovalAuditSummary } from '../lib/pipeline/progressApprovalStage.mjs'

const SEED = {
  strategy_objects: [
    { name: 'A', source: 'seed' },
    { name: 'B', source: 'seed' },
  ],
  standalone_files: [],
}

const FINAL_WITH_INFERRED = {
  strategy_objects: [
    { name: 'A', source: 'seed', scenarios: ['s-01'], target_location: '/x/', creation_profile: 'admin', when_to_use: 'used by s-01' },
    { name: 'B', source: 'seed', scenarios: ['s-02'], target_location: '/x/', creation_profile: 'admin' },
    { name: 'C', source: 'audit_inferred', scenarios: ['s-03'] },
  ],
  standalone_files: [
    { name: 'f.csv', source: 'audit_inferred', scenarios: ['s-04'] },
  ],
}

describe('buildUserApprovalAuditSummary', () => {
  it('returns null when no seed was used', () => {
    expect(buildUserApprovalAuditSummary(null, FINAL_WITH_INFERRED)).toBeNull()
  })

  it('counts kept, per-field enrichment, and audit_inferred names', () => {
    const summary = buildUserApprovalAuditSummary(SEED, FINAL_WITH_INFERRED)
    expect(summary.seed_kept).toBe(2)
    expect(summary.seed_enriched_fields.scenarios).toBe(2)
    expect(summary.seed_enriched_fields.target_location).toBe(2)
    expect(summary.seed_enriched_fields.creation_profile).toBe(2)
    expect(summary.seed_enriched_fields.when_to_use).toBe(1)
    expect(summary.audit_inferred_added).toBe(2)
    expect(summary.audit_inferred_names.sort()).toEqual(['C', 'f.csv'])
  })
})
