import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const loadReadiness = () => import('../../scripts/lib/contract/readiness.mjs')
const fixtureUrl = new URL('./fixtures/implementation-plan-v1.json', import.meta.url)
const fixtureBytes = () => readFileSync(fixtureUrl)
const canonicalPlan = () => JSON.parse(fixtureBytes().toString('utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const codes = result => result.issues.map(({ code }) => code)
const replaceItem = (plan, transform) => ({
  ...plan,
  workItems: plan.workItems.map((item, index) => index === 0 ? transform(item) : item),
})
const input = (plan = canonicalPlan(), contract = null, stage = '0') => ({
  contract: contract ?? { stages: { 0: { workItems: ['S0.3'], decisionRefs: [] } } },
  stage,
  sourceInventory: plan,
})
const assess = async value => (await loadReadiness()).assessReadiness(value)
const mutateField = (item, owner, field, value) => ({
  ...item,
  [owner]: { ...item[owner], [field]: value },
})

const gate = overrides => ({
  id: 'D-NAV-01',
  status: 'approved',
  requiredBeforeStage: '2',
  stage0ApprovalApplies: false,
  userDecisionRef: 'user-message:later-navigation-decision',
  ...overrides,
})
const decisionInput = (decisionGates, decisionRefs = ['D-NAV-01']) => {
  const plan = replaceItem(canonicalPlan(), item => ({ ...item, stage: '2' }))
  const contract = {
    approvedPlan: { approvalRef: 'user-message:stage-0-workflow' },
    decisionGates,
    stages: { 2: { workItems: ['S0.3'], decisionRefs } },
  }
  return input(plan, contract, '2')
}

describe('assessReadiness', () => {
  test('accepts the canonical implementation-plan/v1 work-item DTO', async () => {
    expect(await assess(input())).toEqual({ ready: true, issues: [] })
  })

  test('pins the canonical fixture bytes and current-behavior provenance', () => {
    const plan = canonicalPlan()
    expect(hash(fixtureBytes())).toBe('5f0d1cce404f1af60c1dc643c87cfcab6dd7aedee950c227e9543659f42d693c')
    expect(plan.schemaVersion).toBe('implementation-plan/v1')
    expect(plan.workItems[0].currentBehaviorEvidence[0]).toEqual(expect.objectContaining({
      source: { path: 'tools/cdt-recovery/test/contract/readiness.test.mjs', status: 'existing' },
      provenance: expect.stringContaining('FCR-001 RED test'),
    }))
  })

  test('rejects an unversioned legacy alternate DTO', async () => {
    const legacy = { workItems: [{ id: 'S0.3', currentOwner: 'a.mjs' }], paths: [] }
    expect(codes(await assess(input(legacy)))).toContain('INVALID_IMPLEMENTATION_PLAN_SCHEMA')
  })

  test.each([
    ['owner paths type', item => mutateField(item, 'currentOwner', 'paths', 'a.mjs'), 'OWNER_NOT_FILE'],
    ['owner functions type', item => mutateField(item, 'currentOwner', 'functions', []), 'MISSING_OWNER_FUNCTION'],
    ['current evidence', item => ({ ...item, currentBehaviorEvidence: [] }), 'INCOMPLETE_CURRENT_EVIDENCE'],
    ['evidence provenance', item => ({ ...item, currentBehaviorEvidence: [{ ...item.currentBehaviorEvidence[0], provenance: ' ' }] }), 'INCOMPLETE_CURRENT_EVIDENCE'],
    ['red input type', item => mutateField(item, 'redTest', 'input', null), 'MISSING_RED_INPUT'],
    ['red assertion type', item => mutateField(item, 'redTest', 'assertion', []), 'MISSING_RED_RESULT'],
    ['red expected type', item => mutateField(item, 'redTest', 'expected', null), 'MISSING_RED_RESULT'],
    ['green expected', item => mutateField(item, 'redTest', 'greenExpected', ' '), 'MISSING_GREEN_RESULT'],
    ['green files type', item => mutateField(item, 'greenChange', 'files', 'readiness.mjs'), 'MISSING_GREEN_OWNER'],
    ['green functions type', item => mutateField(item, 'greenChange', 'functions', []), 'MISSING_GREEN_OWNER'],
    ['green consumers type', item => mutateField(item, 'greenChange', 'consumers', {}), 'MISSING_OUTPUT_CONSUMER'],
    ['contract fields type', item => mutateField(item, 'contract', 'fields', ['workItems']), 'UNDECLARED_CONTRACT_POLICY'],
    ['contract identity type', item => mutateField(item, 'contract', 'identity', []), 'UNDECLARED_CONTRACT_POLICY'],
    ['contract states type', item => mutateField(item, 'contract', 'states', 'ready'), 'UNDECLARED_CONTRACT_POLICY'],
    ['contract unknowns type', item => mutateField(item, 'contract', 'unknowns', {}), 'UNDECLARED_CONTRACT_POLICY'],
    ['contract compatibility type', item => mutateField(item, 'contract', 'compatibility', []), 'UNDECLARED_CONTRACT_POLICY'],
    ['verification commands type', item => mutateField(item, 'verification', 'commands', [['npx', 'vitest']]), 'WRAPPER_ONLY_VERIFICATION'],
    ['verification test names type', item => mutateField(item, 'verification', 'expectedTests', {}), 'WRAPPER_ONLY_VERIFICATION'],
    ['verification evidence type', item => mutateField(item, 'verification', 'evidence', ['report.json']), 'WRAPPER_ONLY_VERIFICATION'],
  ])('rejects malformed canonical field: %s', async (_label, transform, code) => {
    expect(codes(await assess(input(replaceItem(canonicalPlan(), transform))))).toContain(code)
  })

  test('binds the RED runner and discovered name to exact verification values', async () => {
    const command = replaceItem(canonicalPlan(), item => mutateField(item, 'redTest', 'runnerCommand', 'npx vitest run unrelated.test.mjs'))
    const name = replaceItem(canonicalPlan(), item => mutateField(item, 'redTest', 'name', 'unrelated test'))
    expect(codes(await assess(input(command)))).toContain('RED_TEST_COMMAND_NOT_VERIFIED')
    expect(codes(await assess(input(name)))).toContain('RED_TEST_IDENTITY_NOT_DISCOVERED')
  })

  test('rejects the stage checker wrapper as the direct RED verification command', async () => {
    const wrapper = 'node tools/cdt-recovery/scripts/check.mjs --stage 0'
    const plan = replaceItem(canonicalPlan(), item => ({
      ...mutateField(item, 'redTest', 'runnerCommand', wrapper),
      verification: { ...item.verification, commands: [wrapper] },
    }))
    expect(codes(await assess(input(plan)))).toContain('WRAPPER_ONLY_VERIFICATION')
  })

  test.each([
    [{ id: ' ', owner: 'product', question: 'Which policy?', material: false }, 'MALFORMED_OPEN_DECISION'],
    [{ id: 'D1', owner: ' ', question: 'Which policy?', material: false }, 'MALFORMED_OPEN_DECISION'],
    [{ id: 'D1', owner: 'product', question: ' ', material: false }, 'MALFORMED_OPEN_DECISION'],
    [{ id: 'D1', owner: 'product', question: 'Which policy?', material: 'false' }, 'MALFORMED_OPEN_DECISION'],
    [{ id: 'D1', owner: 'product', question: 'Which policy?', material: true }, 'OPEN_MATERIAL_DECISION'],
  ])('rejects incomplete or material decision rows', async (decision, code) => {
    const plan = replaceItem(canonicalPlan(), item => ({ ...item, openDecisions: [decision] }))
    expect(codes(await assess(input(plan)))).toContain(code)
  })

  test('rejects duplicated trimmed decision IDs', async () => {
    const row = { id: 'D1', owner: 'product', question: 'Which policy?', material: false }
    const plan = replaceItem(canonicalPlan(), item => ({ ...item, openDecisions: [row, { ...row, id: ' D1 ' }] }))
    expect(codes(await assess(input(plan)))).toContain('DUPLICATE_OPEN_DECISION_ID')
  })

  test.each([
    ['pending gate', [gate({ status: 'pending-user-decision', userDecisionRef: null })], 'DECISION_GATE_UNRESOLVED'],
    ['rejected gate', [gate({ status: 'rejected' })], 'DECISION_GATE_REJECTED'],
    ['missing gate', [], 'DECISION_GATE_MISSING'],
    ['duplicate gate', [gate({}), gate({ status: 'rejected' })], 'DECISION_GATE_CONFLICT'],
    ['no user decision', [gate({ userDecisionRef: null })], 'DECISION_GATE_UNAPPROVED'],
    ['reused Stage 0 approval', [gate({ userDecisionRef: 'user-message:stage-0-workflow' })], 'DECISION_GATE_UNAPPROVED'],
  ])('preserves later-stage decision blocking: %s', async (_label, gates, code) => {
    expect(codes(await assess(decisionInput(gates)))).toContain(code)
  })

  test('accepts a distinct approved later-stage decision and rejects duplicate refs', async () => {
    expect(await assess(decisionInput([gate({})]))).toEqual({ ready: true, issues: [] })
    expect(codes(await assess(decisionInput([gate({})], ['D-NAV-01', 'D-NAV-01'])))).toContain('DECISION_GATE_CONFLICT')
  })
})
