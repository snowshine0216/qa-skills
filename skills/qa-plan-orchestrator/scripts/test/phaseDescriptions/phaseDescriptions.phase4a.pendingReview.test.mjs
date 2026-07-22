// Item 5.5: phase 4a's prompt gains a mandatory pending-review block when
// task.capability_draft_pending_review is set (runPhase2_5.mjs/refine.mjs's
// Item 5.5 stamp) — the agent is instructed to include the exact notice.
// This is a backstop instruction only; phase 4b deterministically re-injects
// the row regardless of agent compliance (applyCapabilityPendingReviewNotice
// in runPhase.mjs), which is what the exact-notice guarantee actually rests
// on.
import { describe, expect, it } from 'vitest'
import { buildPhase4aDescription } from '../../lib/phaseDescriptions/phase4a.mjs'

const baseArgs = {
  featureId: 'BCIN-8337',
  runDir: '/tmp/run',
  paths: { outputDraftPath: '/tmp/run/drafts/qa_plan_phase4a_r1.md' },
  task: { feature_classification: 'user_facing' },
  featureTokenBlock: '',
}

const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }

describe('Phase 4a description — pending-review mandatory block (Item 5.5)', () => {
  it('adds no pending-review instruction when task has no pending-review marker (backward compatible)', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).not.toMatch(/UNREVIEWED draft/)
  })

  it('instructs the drafter to include the exact notice when task.capability_draft_pending_review is set', () => {
    const prompt = buildPhase4aDescription({ ...baseArgs, task: { ...baseArgs.task, capability_draft_pending_review: PENDING } })
    expect(prompt).toContain(PENDING.slug)
    expect(prompt).toContain('UNREVIEWED draft')
    expect(prompt).toContain('Out of Scope')
    expect(prompt).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${baseArgs.featureId} --slug ${PENDING.slug}`)
    expect(prompt).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${baseArgs.featureId} --slug ${PENDING.slug}`)
  })
})
