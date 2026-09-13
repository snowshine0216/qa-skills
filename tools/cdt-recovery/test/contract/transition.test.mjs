import { describe, expect, test } from 'vitest'

const loadTransition = () => import('../../scripts/lib/contract/transition.mjs')
const state = overrides => ({
  stageId: '0', status: 'planned', rootSessionId: null,
  approval: null, receipts: [], merge: null, handoff: null,
  blockedReasons: [], invalidated: [], ...overrides,
})
const handoff = overrides => ({
  path: 'docs/handoffs/stage-0.md', commitSha: 'handoff-1', treeSha: 'tree-1',
  mergeSha: 'merge-1', contentSha256: 'a'.repeat(64), ...overrides,
})

describe('reduceStageEvent', () => {
  test('allows approved Stage 0 bootstrap without a predecessor only', async () => {
    const { reduceStageEvent } = await loadTransition()
    const started = reduceStageEvent(state(), {
      type: 'start', rootSessionId: 'root-A', baselineApproved: true, predecessor: null,
    })
    expect(started).toMatchObject({ stageId: '0', status: 'active', rootSessionId: 'root-A', bootstrap: true })

    const later = reduceStageEvent(state({ stageId: '1' }), {
      type: 'start', rootSessionId: 'root-B', baselineApproved: true, predecessor: null,
    })
    expect(later).toMatchObject({ status: 'blocked', blockedReasons: ['PREDECESSOR_HANDOFF_REQUIRED'] })
  })

  test('blocks Stage 1 when Stage 0 merged but its handoff is not committed', async () => {
    const { reduceStageEvent } = await loadTransition()
    const result = reduceStageEvent(state({ stageId: '1' }), {
      type: 'start', rootSessionId: 'root-B', baselineApproved: true,
      predecessor: { stageId: '0', status: 'merged', mergeSha: 'abc', handoffCommit: null, closingRootSessionId: 'root-A' },
    })
    expect(result).toMatchObject({ status: 'blocked', blockedReasons: ['PREDECESSOR_HANDOFF_REQUIRED'] })
  })

  test('a different subagent does not make the same root session fresh', async () => {
    const { reduceStageEvent } = await loadTransition()
    const result = reduceStageEvent(state({ stageId: '1' }), {
      type: 'start', rootSessionId: 'root-A', subagentId: 'new-child', baselineApproved: true,
      predecessor: {
        stageId: '0', status: 'handoff-committed', closingRootSessionId: 'root-A',
        merge: { sha: 'merge-1' }, handoff: handoff(),
      },
    })
    expect(result).toMatchObject({ status: 'blocked', blockedReasons: ['FRESH_ROOT_SESSION_REQUIRED'] })
  })

  test('missing mandatory E review cannot reach accepted', async () => {
    const { reduceStageEvent } = await loadTransition()
    const result = reduceStageEvent(state({ status: 'awaiting-user-review' }), {
      type: 'accept-review', requiredVisualIds: ['E0.1'], reviewedVisualIds: [], approval: { ref: 'user-message:1' },
    })
    expect(result).toMatchObject({ status: 'awaiting-user-review', blockedReasons: ['MANDATORY_VISUAL_REVIEW_MISSING'] })
    const merged = reduceStageEvent(result, { type: 'merge-succeeded', mergeSha: 'merge-1', prNumber: 42 })
    expect(merged).toMatchObject({ status: 'blocked', blockedReasons: ['ACCEPTANCE_REQUIRED_BEFORE_MERGE'] })
  })

  test('rejected E review leaves the stage open with rejection and next action', async () => {
    const { reduceStageEvent } = await loadTransition()
    const result = reduceStageEvent(state({ status: 'awaiting-user-review' }), {
      type: 'reject-review', evidenceId: 'E0.2', reason: 'layout mismatch', nextAction: 'recapture mobile',
    })
    expect(result).toMatchObject({
      status: 'active', rejection: { evidenceId: 'E0.2', reason: 'layout mismatch' }, nextAction: 'recapture mobile',
    })
  })

  test('handoff failure after merge enters transition-repair without next-stage authority', async () => {
    const { reduceStageEvent } = await loadTransition()
    const merged = reduceStageEvent(state({ status: 'accepted' }), { type: 'merge-succeeded', mergeSha: 'merge-1', prNumber: 42 })
    const repair = reduceStageEvent(merged, { type: 'handoff-failed', reason: 'push failed' })
    expect(repair).toMatchObject({ status: 'transition-repair', nextStageAllowed: false, merge: { sha: 'merge-1', prNumber: 42 } })
  })

  test('close retry preserves merge identity and requests only the missing handoff', async () => {
    const { reduceStageEvent } = await loadTransition()
    const current = state({ status: 'transition-repair', merge: { sha: 'merge-1', prNumber: 42 } })
    const retry = reduceStageEvent(current, { type: 'retry-close', mergeSha: 'merge-1' })
    expect(retry).toMatchObject({ status: 'transition-repair', action: 'write-handoff', mergeRequired: false, nextStageAllowed: false })
  })

  test('close retry can commit the missing handoff without attempting another merge', async () => {
    const { reduceStageEvent } = await loadTransition()
    const current = state({ status: 'transition-repair', merge: { sha: 'merge-1', prNumber: 42 } })
    const retry = reduceStageEvent(current, { type: 'retry-close', mergeSha: 'merge-1' })
    const closed = reduceStageEvent(retry, {
      type: 'handoff-committed', handoff: handoff(), closingRootSessionId: 'root-A',
    })
    expect(closed).toMatchObject({
      status: 'handoff-committed', humanStatus: 'closed', merge: { sha: 'merge-1', prNumber: 42 },
      handoff: handoff(), closingRootSessionId: 'root-A', nextStageAllowed: false,
    })

    const next = reduceStageEvent(state({ stageId: '1' }), {
      type: 'start', rootSessionId: 'root-B', baselineApproved: true, predecessor: closed,
    })
    expect(next).toMatchObject({ status: 'active', bootstrap: false })
  })

  test('rejects a handoff whose merge identity differs from the merged stage', async () => {
    const { reduceStageEvent } = await loadTransition()
    const current = state({ status: 'merged', merge: { sha: 'merge-1', prNumber: 42 } })
    const result = reduceStageEvent(current, {
      type: 'handoff-committed', handoff: handoff({ mergeSha: 'merge-other' }),
    })
    expect(result).toMatchObject({ status: 'blocked', blockedReasons: ['HANDOFF_MERGE_IDENTITY_MISMATCH'] })
  })

  test.each([
    ['null event', null],
    ['missing event type', {}],
    ['malformed identity domains', { type: 'identity-changed', domains: [null] }],
  ])('returns a typed blocked state for %s', async (_label, event) => {
    const { reduceStageEvent } = await loadTransition()
    expect(() => reduceStageEvent(state(), event)).not.toThrow()
    expect(reduceStageEvent(state(), event)).toMatchObject({
      status: 'blocked', blockedReasons: ['MALFORMED_STAGE_EVENT'], nextStageAllowed: false,
    })
  })

  test('post-review code, source, or reference change invalidates receipts and approval', async () => {
    const { reduceStageEvent } = await loadTransition()
    const reviewed = state({ status: 'accepted', approval: { ref: 'user-message:1' }, receipts: ['A0.1', 'E0.1'] })
    const result = reduceStageEvent(reviewed, { type: 'identity-changed', domains: ['code', 'source', 'reference'] })
    expect(result).toMatchObject({ status: 'active', approval: null, receipts: [], invalidated: ['code', 'source', 'reference'] })
  })

  test('v2 identity change invalidates only affected evidence and retains unrelated claim acceptance', async () => {
    const { reduceStageEvent } = await loadTransition()
    const reviewed = state({ status: 'accepted', approval: { evidenceIds: ['E0.1'] },
      receipts: [{ evidenceId: 'A0.1' }, { evidenceId: 'E0.1' }] })
    const result = reduceStageEvent(reviewed, { type: 'identity-changed', schema: 'cdt-evidence-lineage-transition/v2',
      domains: ['code'], affectedEvidenceIds: ['A0.1'] })
    expect(result).toMatchObject({ status: 'active', approval: { evidenceIds: ['E0.1'] },
      receipts: [{ evidenceId: 'E0.1' }], invalidatedEvidenceIds: ['A0.1'], nextStageAllowed: false })
  })
})
