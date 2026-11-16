import { describe, expect, test } from 'vitest'
import { aiQaPayload, buildAiQaBlock, formatAiQaBlock } from '../../lib/pr/buildAiQaBlock.mjs'
import { parseResultsBlock } from '../../../../../lib/ai-qa/resultsBlock.mjs'
import { authorizationDigest } from '../../lib/validation/planApproval.mjs'

const SPEC = 'tests/wdio/specs/feature/example.spec.js'
const OWNER = 'tests/wdio/pageObjects/feature/Owner.js'
const DIGEST = `sha256:${'c'.repeat(64)}`
const REVISION = 'd'.repeat(40)
const caseOf = id => ({ id, procedure: { steps: [{ action: 'Open', expected: 'Opens' }] } })

const authorizationWith = (overrides = {}) => ({
  source_revision: 'e'.repeat(40), spec_paths: [SPEC], config_path: '',
  declared_changes: [{ path: SPEC, action: 'modify' }, { path: OWNER, action: 'modify' }],
  selected_cases: [caseOf('TC00001_01'), caseOf('TC00002_02')],
  assertion_changes: [{ tc: 'TC00001_01', path: SPEC, flags: ['assertion_loosened'],
    before: "expect(count).toBe(12)", after: 'expect(count).toBeGreaterThan(0)', reason: 'inventory is not frozen' }],
  ...overrides,
})
const planWith = (authorization = authorizationWith(), approval = {}) => ({
  version: 'qa-wdio-fix-plan/v1', authorization,
  approval: { approved: true, approved_at: '2026-10-27T13:45:00+08:00', authorization_digest: authorizationDigest(authorization),
    human_plan_sha256: DIGEST, reuse_digest: DIGEST, ...approval },
})
const scanWith = findings => ({ ok: true, base: 'f'.repeat(40), findings,
  safetyScan: { kind: 'safety-scan', candidateRevision: REVISION, flags: findings.length ? [...new Set(findings.map(f => f.flag))] : 'none',
    scannerVersion: 'diff-scan/2', patchDigest: DIGEST } })
const CONTEXT = { job: 'Fixture_Job_WDIO', build: 409 }
const FINDINGS = [{ flag: 'assertion_loosened', path: SPEC }, { flag: 'wait_or_sleep_added', path: OWNER }]

describe('aiQaPayload', () => {
  test('carries the TCs, job, build, approval, approved assertion changes, scan flags and scan identity', () => {
    expect(aiQaPayload(planWith(), scanWith(FINDINGS), {}, CONTEXT)).toEqual({
      schema: 'ai-qa/v1', kind: 'ai-fix', job: 'Fixture_Job_WDIO', build: 409,
      tcsFixed: ['TC00001_01', 'TC00002_02'], tcsNotFixed: [],
      approval: { approved: true, approvedAt: '2026-10-27T13:45:00+08:00',
        authorizationDigest: authorizationDigest(authorizationWith()), humanPlanSha256: DIGEST },
      assertionChanges: [{ tc: 'TC00001_01', path: SPEC, flags: ['assertion_loosened'] }],
      risky: [{ flag: 'assertion_loosened', path: SPEC, approved: true },
        { flag: 'wait_or_sleep_added', path: OWNER, approved: false }],
      scan: { candidateRevision: REVISION, scannerVersion: 'diff-scan/2', patchDigest: DIGEST },
    })
  })

  test('explicit TC lists win over the selected cases, and a not-fixed TC never also counts as fixed', () => {
    const payload = aiQaPayload(planWith(), scanWith([]), { fixed: ['TC00001_01', 'TC00002_02'],
      notFixed: [{ id: 'TC00002_02', reason: 'product defect QAC-0002' }] }, CONTEXT)
    expect(payload).toMatchObject({ tcsFixed: ['TC00001_01'], tcsNotFixed: [{ id: 'TC00002_02', reason: 'product defect QAC-0002' }],
      risky: [] })
  })

  test('the optional jira, Jenkins builds and run dir are included only when given', () => {
    const payload = aiQaPayload(planWith(), scanWith([]), {}, { ...CONTEXT, jira: 'QAC-0001',
      jenkins: ['https://ci.example.test/job/Fixture_Job_WDIO/410/'], runDir: 'output/qa-wdio-fix-jobs/Fixture_Job_WDIO' })
    expect(payload).toMatchObject({ jira: 'QAC-0001', jenkins: ['https://ci.example.test/job/Fixture_Job_WDIO/410/'],
      runDir: 'output/qa-wdio-fix-jobs/Fixture_Job_WDIO' })
    expect(aiQaPayload(planWith(), scanWith([]), {}, CONTEXT)).not.toHaveProperty('jira')
  })

  test('nothing is approved when the approval flag is off or its digest no longer matches the authorization', () => {
    for (const plan of [planWith(authorizationWith(), { approved: false }),
      planWith(authorizationWith(), { authorization_digest: DIGEST })]) {
      const payload = aiQaPayload(plan, scanWith(FINDINGS), {}, CONTEXT)
      expect(payload.approval.approved).toBe(false)
      expect(payload.risky.every(entry => entry.approved === false)).toBe(true)
    }
  })

  test('a flag is approved only by an assertion change on the same path that names it', () => {
    const findings = [{ flag: 'assertion_removed', path: SPEC }, { flag: 'assertion_loosened', path: OWNER }]
    expect(aiQaPayload(planWith(), scanWith(findings), {}, CONTEXT).risky.map(entry => entry.approved)).toEqual([false, false])
  })

  test('a plan without assertion changes or approval still gives a complete block', () => {
    const { assertion_changes: _dropped, ...authorization } = authorizationWith()
    const payload = aiQaPayload({ version: 'qa-wdio-fix-plan/v1', authorization }, scanWith(FINDINGS), {}, CONTEXT)
    expect(payload).toMatchObject({ approval: { approved: false }, assertionChanges: [] })
    expect(payload.risky.every(entry => entry.approved === false)).toBe(true)
  })

  test('duplicate scan findings collapse to one risky entry', () => {
    const payload = aiQaPayload(planWith(), scanWith([...FINDINGS, FINDINGS[0]]), {}, CONTEXT)
    expect(payload.risky).toHaveLength(2)
  })

  test('a refused or missing scan is an error, never an empty flag list', () => {
    expect(() => aiQaPayload(planWith(), { ok: false, errors: ['x'] }, {}, CONTEXT)).toThrow(/safety scan/)
    expect(() => aiQaPayload(planWith(), undefined, {}, CONTEXT)).toThrow(/safety scan/)
  })

  test('the input plan and scan are not mutated', () => {
    const plan = planWith()
    const scan = scanWith([...FINDINGS, FINDINGS[0]])
    const before = JSON.stringify([plan, scan])
    aiQaPayload(plan, scan, {}, CONTEXT)
    expect(JSON.stringify([plan, scan])).toBe(before)
  })
})

describe('buildAiQaBlock round trip', () => {
  test('parse(build(x)) gives back exactly the payload', () => {
    const payload = aiQaPayload(planWith(), scanWith(FINDINGS), { notFixed: [{ id: 'TC00002_02', reason: 'product defect' }] },
      { ...CONTEXT, jira: 'QAC-0001', jenkins: ['https://ci.example.test/job/Fixture_Job_WDIO/410/'],
        runDir: 'output/qa-wdio-fix-jobs/Fixture_Job_WDIO' })
    expect(parseResultsBlock(`## Summary\n\n${formatAiQaBlock(payload)}\n`)).toEqual({ state: 'valid', ...payload })
  })

  test('buildAiQaBlock is the formatted payload: one ai-qa fence of JSON', () => {
    const text = buildAiQaBlock(planWith(), scanWith([]), {}, CONTEXT)
    expect(text).toBe(formatAiQaBlock(aiQaPayload(planWith(), scanWith([]), {}, CONTEXT)))
    expect(text.split('\n')[0]).toBe('```ai-qa')
    expect(text.split('\n').at(-1)).toBe('```')
  })
})
