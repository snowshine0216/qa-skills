import { describe, expect, test } from 'vitest'

const loadApproval = () => import('../../scripts/lib/evidence/approval.mjs')
const evidenceDigest = 'a'.repeat(64)
const stage = { id: '0', visual: [{ id: 'E0.1' }, { id: 'E0.2' }] }
const approval = () => ({
  schema: 'cdt-stage-approval/v1',
  source: 'user-message',
  reviewerKind: 'user',
  userMessageRef: 'user-message:turn-42',
  decision: 'accepted',
  scope: 'stage-evidence-packet',
  stageId: '0',
  evidenceDigest,
  evidenceIds: ['E0.1', 'E0.2'],
})
const codes = result => result.issues.map(({ code }) => code)

describe('validateApproval', () => {
  test('binds an actual user message to the exact closure evidence, stage, and evidence IDs', async () => {
    const { validateApproval } = await loadApproval()
    expect(validateApproval({ approval: approval(), evidenceDigest, evidenceValid: true, stage })).toEqual({ valid: true, issues: [] })
  })

  test.each([
    ['agent review', value => { value.source = 'agent-review'; value.reviewerKind = 'agent'; }, 'USER_APPROVAL_REQUIRED'],
    ['generic prior plan approval', value => { value.scope = 'plan'; value.userMessageRef = 'user-message:stage-0-plan'; }, 'APPROVAL_SCOPE_MISMATCH'],
    ['stale evidence', value => { value.evidenceDigest = 'b'.repeat(64); }, 'APPROVAL_EVIDENCE_DIGEST_MISMATCH'],
    ['wrong stage', value => { value.stageId = '1'; }, 'APPROVAL_STAGE_MISMATCH'],
    ['missing reviewed evidence', value => { value.evidenceIds = ['E0.1']; }, 'APPROVAL_EVIDENCE_MISMATCH'],
    ['missing user message ref', value => { value.userMessageRef = ''; }, 'USER_APPROVAL_REQUIRED'],
  ])('rejects %s', async (_label, mutate, code) => {
    const value = approval()
    mutate(value)
    const { validateApproval } = await loadApproval()
    expect(codes(validateApproval({ approval: value, evidenceDigest, evidenceValid: true, stage }))).toContain(code)
  })

  test('rejects approval when closure evidence did not validate', async () => {
    const { validateApproval } = await loadApproval()
    expect(codes(validateApproval({ approval: approval(), evidenceDigest, evidenceValid: false, stage }))).toContain('APPROVAL_EVIDENCE_INVALID')
  })
})
