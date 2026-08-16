import { readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stage1ArtifactPaths } from '../lib/stage1-evidence.mjs'
import { rebuildSourceArtifacts } from '../lib/source-rebuild.mjs'
import { COMMIT, createStage1Fixture, readJsonArtifact, writeJsonArtifact } from './stage1-evidence-fixture.mjs'
import rebuildFixture from './fixtures/revised-source-rebuild.json' with { type: 'json' }

const mutateJson = async (fixture, path, mutate) => {
  const value = await readJsonArtifact(fixture.root, path)
  await writeJsonArtifact(fixture.root, path, mutate(value))
}

const refreshE1Markdown = async ({ root }) => {
  const candidateJson = await readFile(join(root, 'eyeball/E1/candidate-customer-issues.json'), 'utf8')
  const reconciliationJson = await readFile(join(root, 'eyeball/E1/reconciliation.json'), 'utf8')
  const markdown = `commit: ${COMMIT}\ncandidateJsonSha256: ${createHash('sha256').update(candidateJson).digest('hex')}\nreconciliationJsonSha256: ${createHash('sha256').update(reconciliationJson).digest('hex')}\n`
  await Promise.all([
    writeFile(join(root, 'eyeball/E1/candidate-customer-issues.md'), markdown),
    writeFile(join(root, 'eyeball/E1/reconciliation.md'), markdown),
  ])
}

const rejects = async (mutate) => {
  const fixture = await createStage1Fixture()
  await mutate(fixture)
  await expect(fixture.validate()).rejects.toThrow()
}

describe('Stage 1 evidence closure semantics', () => {
  it('accepts the complete prescribed real-file closure', async () => {
    const fixture = await createStage1Fixture()
    const closure = await fixture.validate()
    expect(closure.artifactHashes).toHaveProperty('automated/A3/result.json')
  })

  it.each([
    ['A2', 'automated/A2/vitest.json'],
    ['A4', 'automated/A4/vitest.json'],
  ])('rejects copied prior-run %s Vitest JSON', (_id, path) => rejects((fixture) => mutateJson(fixture, path, (value) => ({
    ...value, startTime: Date.parse('2026-08-08T23:59:59.000Z'),
  }))))

  it.each([
    ['A2', 'automated/A2/vitest.json', [
      'searchJqlPages follows nextPageToken through the current Jira search endpoint',
      'revised source JQL contract contains each of the exact five projects once and excludes BCEN and BHDE',
      'normalizeSourceRecordV2 preserves bounded provenance without persisting raw Jira or customer text',
    ]],
    ['A4', 'automated/A4/vitest.json', [
      'writeSourceRecord writes only sanitized JSON through an atomic rename',
      'publishGeneration keeps the last-known-good manifest when a crash occurs before the manifest rename',
    ]],
  ])('rejects a filtered sentinel-only %s Vitest run', (_id, path, sentinels) => rejects((fixture) => mutateJson(
    fixture, path, (value) => ({
      ...value,
      numPassedTests: sentinels.length,
      testResults: value.testResults.map((suite) => ({
        ...suite,
        assertionResults: suite.assertionResults.map((assertion) => ({
          ...assertion,
          status: sentinels.includes(assertion.fullName) ? 'passed' : 'skipped',
        })),
      })),
    })
  )))

  it('rejects a raw Vitest payload with a missing declared suite identity', () => rejects((fixture) => mutateJson(
    fixture, 'automated/A2/vitest.json', (value) => ({ ...value, testResults: value.testResults.slice(1) })
  )))

  it('rejects E1 Markdown that omits the derived JSON payload hashes', () => rejects(({ root }) =>
    writeFile(join(root, 'eyeball/E1/reconciliation.md'), `commit: ${COMMIT}\n`)))

  it('rejects E1 generated before the candidate commit', () => rejects(async (fixture) => {
    await mutateJson(fixture, 'eyeball/E1/reconciliation.json', (value) => ({ ...value, generatedAt: '2026-08-08T23:59:59.000Z' }))
    await refreshE1Markdown(fixture)
  }))

  it('rejects A3 when the active manifest does not name the rebuilt generation', () => rejects((fixture) =>
    mutateJson(fixture, 'automated/A3/manifest.json', (value) => ({ ...value, generation: 'generations/other' }))))

  it('accepts real rebuild output containing nested source-record files', async () => {
    const fixture = await createStage1Fixture()
    await rm(join(fixture.root, 'automated/A3'), { recursive: true })
    await rebuildSourceArtifacts({
      fixture: rebuildFixture,
      outputDir: join(fixture.root, 'automated/A3'),
      commit: COMMIT,
    })

    const closure = await fixture.validate()
    expect(Object.keys(closure.artifactHashes).some((path) => path.endsWith('/source-records/BCDA-1.json'))).toBe(true)
  })

  it.each(stage1ArtifactPaths())('rejects truly absent prescribed artifact %s', (path) =>
    rejects(async ({ root }) => unlink(join(root, path))))

  it.each([
    ['failed A1', 'automated/A1/vitest.json', (value) => ({ ...value, success: false })],
    ['failed A2', 'automated/A2/vitest.json', (value) => ({ ...value, numFailedTests: 1 })],
    ['failed A4', 'automated/A4/vitest.json', (value) => ({ ...value, success: false })],
  ])('rejects %s Vitest evidence', (_label, path, mutate) => rejects((fixture) =>
    mutateJson(fixture, path, mutate)))

  const jsonArtifactPaths = stage1ArtifactPaths().filter((path) => path.endsWith('.json'))
  const markdownArtifactPaths = stage1ArtifactPaths().filter((path) => path.endsWith('.md'))

  it.each(jsonArtifactPaths)(
    'rejects malformed JSON artifact %s', (path) => rejects(({ root }) =>
      writeFile(join(root, path), '{malformed-json\n')))

  it.each(markdownArtifactPaths)(
    'rejects an empty Markdown byte artifact %s', (path) => rejects(({ root }) =>
      writeFile(join(root, path), '')))

  it.each(markdownArtifactPaths)(
    'rejects non-text or unsafe Markdown bytes in %s', (path) => rejects(({ root }) =>
      writeFile(join(root, path), Buffer.from([0x00, 0xff]))))

  it.each([
    ['wrong commit', 'automated/A1/result.json', (value) => ({ ...value, commit: 'f'.repeat(40) })],
    ['wrong v2 policy', 'automated/A3/result.json', (value) => ({ ...value, policyVersions: { new: 'customer-defect-source-v1' } })],
    ['wrong rebuild schema', 'automated/A3/result.json', (value) => ({ ...value, schemaVersion: 'v2' })],
    ['missing artifact hashes', 'automated/A3/result.json', (value) => ({ ...value, artifactHashes: {} })],
    ['invalid artifact hash', 'automated/A3/result.json', (value) => ({ ...value, artifactHashes: { source: 'bad' } })],
    ['missing high-water marks', 'automated/A3/result.json', (value) => ({ ...value, highWaterMarks: {} })],
    ['invalid high-water marks', 'automated/A3/result.json', (value) => ({ ...value, highWaterMarks: { sourceRevision: 'invalid', journalLines: -1 } })],
    ['excluded source record', 'automated/A3/result.json', (value) => ({ ...value, excludedProjectRecordCount: 1 })],
    ['replayed mismatch', 'automated/A3/result.json', (value) => ({ ...value, replayMismatchCount: 1 })],
    ['reconciliation mismatch', 'eyeball/E1/reconciliation.json', (value) => ({ ...value, mismatchCount: 1 })],
    ['excluded reconciliation project', 'eyeball/E1/reconciliation.json', (value) => ({ ...value, excludedProjectCount: 1 })],
    ['empty candidate roster', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: [] })],
    ['candidate count mismatch', 'eyeball/E1/reconciliation.json', (value) => ({ ...value, issueCount: 2 })],
    ['candidate source scope mismatch', 'eyeball/E1/reconciliation.json', (value) => ({ ...value, records: [{ issueKey: 'BCDA-2' }] })],
    ['candidate commit mismatch', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, candidateCommit: 'f'.repeat(40) })) })],
    ['candidate key/project mismatch', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, key: 'BCFR-1' })) })],
    ['candidate source revision without an ISO timezone', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, sourceRevision: '2026-08-09T00:00:00' })) })],
    ['escalated reason/predicate mismatch', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, escalated: false })) })],
    ['untouched reason/predicate mismatch', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, membershipReason: 'untouched_unscheduled', escalated: true, supportOnly: false })) })],
    ['non-triage reason/predicate mismatch', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, membershipReason: 'not_triage_eligible', escalated: true, inTriage: false })) })],
    ['non-customer reason marked in triage', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, membershipReason: 'not_customer_defect', inTriage: true })) })],
    ['unexpected candidate field', 'eyeball/E1/candidate-customer-issues.json', (value) => ({ ...value, candidates: value.candidates.map((candidate) => ({ ...candidate, unexpected: true })) })],
  ])('rejects %s', (_label, path, mutate) => rejects((fixture) => mutateJson(fixture, path, mutate)))

  it.each([
    ['key', null], ['project', null], ['sourceRevision', null], ['escalated', 'true'],
    ['unscheduled', 'true'], ['supportOnly', 'false'], ['inTriage', 'true'],
    ['membershipReason', null], ['commentCount', '1'], ['changelogCount', '2'],
    ['excludedProjectCount', '0'], ['candidateCommit', null],
  ])('rejects an ill-typed candidate %s', (field, value) => rejects((fixture) => mutateJson(
    fixture, 'eyeball/E1/candidate-customer-issues.json', (report) => ({
      ...report, candidates: report.candidates.map((candidate) => ({ ...candidate, [field]: value })),
    }))))

  it.each([
    ['support registry mismatch', async ({ registryPath }) => writeFile(registryPath, '{"supportActorAccountIds":["support-2"]}\n')],
    ['active account mismatch', (fixture) => mutateJson(fixture, 'approvals/support-actor-allowlist.json', (value) => ({ ...value, activeAccountIds: ['support-2'] }))],
    ['support hash mismatch', (fixture) => mutateJson(fixture, 'approvals/support-actor-allowlist.json', (value) => ({ ...value, registryHash: 'b'.repeat(64) }))],
    ['invalid Case Status decision', (fixture) => mutateJson(fixture, 'approvals/case-status-semantic-decision.json', (value) => ({ ...value, fieldName: 'Priority' }))],
    ['deferred Case Status decision without the exact Jira field ID', (fixture) => mutateJson(fixture, 'approvals/case-status-semantic-decision.json', (value) => ({ ...value, decision: 'deferred', fieldName: 'caseStatusCandidate', fieldId: null }))],
    ['deferred Case Status decision for a different Jira field', (fixture) => mutateJson(fixture, 'approvals/case-status-semantic-decision.json', (value) => ({ ...value, decision: 'deferred', fieldName: 'caseStatusCandidate', fieldId: 'customfield_99999' }))],
  ])('rejects %s', (_label, mutate) => rejects(mutate))
})
