import { describe, expect, test } from 'vitest'
import {
  validateAcceptedEvidenceLimitations,
  validateEvidenceLimitPolicies,
} from '../../scripts/lib/evidence/evidenceLimitations.mjs'
import { validateAttemptSources } from '../../scripts/lib/evidence/evidenceLimitationAttempts.mjs'
import { limitationFixture as fixture, rebindSourceAttempt } from './fixtures/limitations.mjs'

describe('typed evidence limitations', () => {
  test('typed evidence limitations bind exact stage decision attempts and raw issue digest', () => {
    const value = fixture()
    expect(validateEvidenceLimitPolicies(value.policies, '7')).toEqual([])
    const result = validateAcceptedEvidenceLimitations({ stage: value.stage, rows: value.rows,
      readArtifact: path => value.artifacts.get(path), readRepositoryBytes: path => value.sources.get(path) })
    expect(result).toMatchObject({ valid: true, issues: [] })
    expect(result.acceptedLimitations).toEqual(value.policies.map(policy => ({
      decisionId: policy.decisionId, stageId: '7', evidenceId: policy.evidenceId,
      technicalStatus: policy.technicalStatus, decisionSha256: policy.decisionArtifact.sha256,
      sourceAttemptSha256s: policy.sourceAttempts.map(row => row.sha256),
      requiredTestsProofSha256s: policy.requiredTestsProof
        ? [policy.requiredTestsProof.receipt.sha256, policy.requiredTestsProof.report.sha256] : [],
      rawIssueDigest: policy.rawIssueDigest,
    })))
  })

  test.each([
    ['wrong stage', value => { value.rows[0].acceptedLimitation.stageId = '6' }],
    ['wrong ID', value => { value.rows[0].acceptedLimitation.evidenceId = 'A7.1' }],
    ['stale hash', value => { value.rows[0].acceptedLimitation.sourceAttempts[0].sha256 = '0'.repeat(64) }],
    ['broad code only', value => { value.rows[0].acceptedLimitation.rawIssues[0].code = 'TEST_RUN_FAILED' }],
    ['extra issue', value => { value.rows[0].acceptedLimitation.rawIssues.push({ code: 'EXTRA' }) }],
    ['changed attempt', value => { value.artifacts.set('attempts/a73.json', Buffer.from(JSON.stringify({ id: 'A7.3', exitCode: 0 }))) }],
    ['changed full-run raw log', value => { value.artifacts.set('npm-test/run-1/stdout.txt', Buffer.from('changed')) }],
    ['false pass', value => { value.rows[1].acceptedLimitation.technicalStatus = 'passed' }],
    ['A7.4', value => { value.rows[1].acceptedLimitation.evidenceId = 'A7.4' }],
    ['dropped v2 acceptance refs', value => { value.rows[0].acceptanceRefs = [] }],
  ])('blocks %s without accepting the changed record', (_label, mutate) => {
    const value = fixture()
    mutate(value)
    const result = validateAcceptedEvidenceLimitations({ stage: value.stage, rows: value.rows,
      readArtifact: path => value.artifacts.get(path), readRepositoryBytes: path => value.sources.get(path) })
    expect(result.valid).toBe(false)
    expect(result.acceptedLimitations).toHaveLength(2)
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'INVALID_EVIDENCE_LIMITATION' }),
    ]))
  })

  test.each([
    ['a self-declared subset', () => fixture({ stageExpectedTests: ['mandatory one', 'mandatory two', 'mandatory three'] })],
    ['duplicate or contradictory assertion outcomes', () => fixture({ assertions: [
      { title: 'mandatory one', status: 'passed' }, { title: 'mandatory one', status: 'failed' },
      { title: 'mandatory two', status: 'passed' },
    ] })],
    ['a stale mandatory source hash', () => { const value = fixture(); value.sources.set('src/mandatory.mjs', Buffer.from('changed')); return value }],
  ])('rejects %s in the A7.2 required-tests proof', (_label, build) => {
    const value = build()
    const result = validateAcceptedEvidenceLimitations({ stage: value.stage, rows: value.rows,
      readArtifact: path => value.artifacts.get(path), readRepositoryBytes: path => value.sources.get(path) })
    expect(result.valid).toBe(false)
    expect(result.acceptedLimitations.map(row => row.evidenceId)).not.toContain('A7.2')
  })

  test('returns canonical contract order and rejects duplicate evidence claims', () => {
    const reversed = fixture()
    reversed.rows.reverse()
    const ordered = validateAcceptedEvidenceLimitations({ stage: reversed.stage, rows: reversed.rows,
      readArtifact: path => reversed.artifacts.get(path),
      readRepositoryBytes: path => reversed.sources.get(path) })
    expect(ordered.acceptedLimitations.map(row => row.evidenceId)).toEqual(['A7.2', 'A7.3', 'E7.1'])
    const duplicate = fixture()
    duplicate.rows.push(structuredClone(duplicate.rows[0]))
    const result = validateAcceptedEvidenceLimitations({ stage: duplicate.stage, rows: duplicate.rows,
      readArtifact: path => duplicate.artifacts.get(path),
      readRepositoryBytes: path => duplicate.sources.get(path) })
    expect(result.valid).toBe(false)
    expect(result.acceptedLimitations.map(row => row.evidenceId)).toEqual(['A7.3', 'E7.1'])
  })

  test.each([
    ['A7.2 reconciliation schema', 'A7.2', 1, { schema: 'other', workItemId: 'A7.2' }],
    ['A7.2 reconciliation facts', 'A7.2', 1, { schema: 'cdt-stage7-skip-reconciliation/v1',
      workItemId: 'A7.3', status: 'passed', retainedRun2: { exitCode: 0 } }],
    ['A7.3 command identity', 'A7.3', 0, { id: 'A7.3', exitCode: 3,
      argv: ['node', 'capture.mjs', '--stage', '6', '--mode', 'candidate-isolated'] }],
    ['A7.3 capture identity', 'A7.3', 1, { schema: 'cdt-browser-capture/v1', stageId: '7',
      evidenceId: 'A7.4', mode: 'live', sourceMode: 'live', realInstanceAcceptance: false,
      e71Accepted: false, liveInstance: { status: 'unavailable' }, servedIdentity: null }],
    ['E7.1 listener state', 'E7.1', 1, { schema: 'cdt-live-listener-probe/v1',
      url: 'http://127.0.0.1:4320/?view=statistics', listening: true, readOnly: true, productionStarted: false }],
  ])('rejects hash-consistent wrong %s', (_label, evidenceId, index, body) => {
    const value = fixture(); rebindSourceAttempt(value, evidenceId, index, body)
    const result = validateAcceptedEvidenceLimitations({ stage: value.stage, rows: value.rows,
      readArtifact: path => value.artifacts.get(path), readRepositoryBytes: path => value.sources.get(path) })
    expect(result.valid).toBe(false)
    expect(result.acceptedLimitations.map(row => row.evidenceId)).not.toContain(evidenceId)
  })

  test.each([
    ['missing E7.1 URLs', 'E7.1', (first, second) => { delete first.url; delete second.url }],
    ['empty E7.1 URLs', 'E7.1', (first, second) => { first.url = ''; second.url = '' }],
    ['malformed E7.1 URLs', 'E7.1', (first, second) => { first.url = 'not-a-url'; second.url = 'not-a-url' }],
    ['undeclared E7.1 URLs', 'E7.1', (first, second) => { first.url = 'http://127.0.0.1:4321/?view=statistics'; second.url = first.url }],
    ['undeclared A7.3 command and capture URL', 'A7.3', (first, second) => {
      const index = first.argv.indexOf('--url'); first.argv[index + 1] = 'http://127.0.0.1:4321/?view=statistics'; second.url = first.argv[index + 1]
    }],
  ])('rejects %s even when paired source values agree', (_label, evidenceId, mutate) => {
    const value = fixture(); const policy = value.policies.find(row => row.evidenceId === evidenceId)
    const attempts = policy.sourceAttempts.map(ref => JSON.parse(value.artifacts.get(ref.path).toString('utf8')))
    mutate(...attempts)
    expect(validateAttemptSources({ policy, attempts })).toBe(false)
  })
})
