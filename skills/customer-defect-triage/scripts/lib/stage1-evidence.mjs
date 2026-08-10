import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { candidateCommitAuthoredAt } from './live-source-approval.mjs'
import { hashSupportActorRegistry, validateCaseStatusSemanticDecision, validateSupportActorApproval } from './source-approvals.mjs'
import { SOURCE_MEMBERSHIP_REASONS } from './source-policy.mjs'
import { EXACT_SOURCE_PROJECTS } from './source-scope.mjs'
import { STAGE1_VITEST_CONTRACT } from './stage1-vitest-contract.mjs'

export const STAGE1_EVIDENCE = Object.freeze([
  ['A1', 'automated/A1/result.json', ['automated/A1/vitest.json', 'automated/A1/result.json']],
  ['A2', 'automated/A2/vitest.json', ['automated/A2/vitest.json']],
  ['A3', 'automated/A3/result.json', ['automated/A3/result.json']],
  ['A4', 'automated/A4/vitest.json', ['automated/A4/vitest.json']],
  ['A5', 'automated/A5/result.json', ['automated/A5/result.json']],
  ['E1', 'eyeball/E1/reconciliation.json', ['eyeball/E1/candidate-customer-issues.json', 'eyeball/E1/candidate-customer-issues.md', 'eyeball/E1/reconciliation.json', 'eyeball/E1/reconciliation.md']],
  ['E2', 'approvals/case-status-semantic-decision.json', ['approvals/support-actor-allowlist.json', 'approvals/case-status-semantic-decision.json']],
].map(([id, primaryPath, paths]) => Object.freeze({ id, primaryPath, paths: Object.freeze(paths) })))

export const stage1EvidencePath = (id) => STAGE1_EVIDENCE.find((item) => item.id === id)?.primaryPath
export const stage1ArtifactPaths = () => STAGE1_EVIDENCE.flatMap(({ paths }) => paths).sort()
const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const success = (result) => result?.success === true && result?.numFailedTests === 0
const candidateKeys = Object.freeze(['key', 'project', 'sourceRevision', 'escalated', 'unscheduled', 'supportOnly', 'inTriage', 'membershipReason', 'commentCount', 'changelogCount', 'excludedProjectCount', 'candidateCommit'])
const projects = EXACT_SOURCE_PROJECTS
const validHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const validCommit = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value)
const validIsoRevision = (value) => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(value) &&
  Number.isFinite(Date.parse(value))
const validHighWaterMarks = (value) => Number.isFinite(Date.parse(value?.sourceRevision)) &&
  Number.isInteger(value.journalLines) && value.journalLines >= 0
const validArtifactHashes = (value) => value && !Array.isArray(value) &&
  Object.keys(value).length > 0 && Object.values(value).every(validHash)
const sameKeys = (left, right) => JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
const exactKeys = (value, keys) => value && !Array.isArray(value) &&
  sameKeys(Object.keys(value), keys)
const validReasonPredicates = (row) => {
  if (row.membershipReason === 'escalated') return row.escalated && row.inTriage
  if (row.membershipReason === 'untouched_unscheduled') {
    return !row.escalated && row.unscheduled && row.supportOnly && row.inTriage
  }
  if (row.membershipReason === 'not_triage_eligible') {
    return !row.inTriage && !row.escalated && !(row.unscheduled && row.supportOnly)
  }
  return row.membershipReason === 'not_customer_defect' && !row.inTriage
}
const validCandidate = (row, commit) => exactKeys(row, candidateKeys) &&
  /^[A-Z][A-Z0-9]+-\d+$/.test(row.key) && row.key.split('-')[0] === row.project && projects.includes(row.project) &&
  validIsoRevision(row.sourceRevision) &&
  ['escalated', 'unscheduled', 'supportOnly', 'inTriage'].every((key) => typeof row[key] === 'boolean') &&
  SOURCE_MEMBERSHIP_REASONS.includes(row.membershipReason) && validReasonPredicates(row) &&
  ['commentCount', 'changelogCount', 'excludedProjectCount'].every((key) => Number.isInteger(row[key]) && row[key] >= 0) &&
  row.excludedProjectCount === 0 && validCommit(row.candidateCommit) && row.candidateCommit === commit
const validMarkdownBytes = (value) => typeof value === 'string' && value.length > 0 &&
  !/[\u0000\uFFFD]/.test(value)

const exactVitestBinding = ({ id, payload, text, commit, authoredAt }) => {
  const expected = STAGE1_VITEST_CONTRACT[id]
  const validStart = Number.isFinite(payload?.startTime) && payload.startTime >= Date.parse(authoredAt)
  const suites = payload?.testResults ?? []
  const expectedCount = expected.reduce((count, suite) => count + suite.assertions.length, 0)
  const completeSuites = suites.length === expected.length && expected.every(({ path, assertions }) => {
    const matches = suites.filter((suite) => typeof suite?.name === 'string' && suite.name.endsWith(path))
    return matches.length === 1 && sameKeys(matches[0].assertionResults?.map(({ fullName }) => fullName) ?? [], assertions) &&
      matches[0].assertionResults.every(({ status }) => status === 'passed')
  })
  const completeRun = payload?.numPassedTests === expectedCount && payload?.numTotalTests === expectedCount
  if (!success(payload) || !validStart || !completeSuites || !completeRun) {
    throw new Error(`Stage 1 ${id} Vitest evidence is stale or incomplete`)
  }
  return Object.freeze({ candidateCommit: commit, payloadHash: sha256(text), startTime: payload.startTime, passedTestCount: payload.numPassedTests })
}

const dynamicA3Artifacts = async ({ outputDir, result, deps }) => {
  const manifestPath = 'automated/A3/manifest.json'
  const manifest = JSON.parse(await deps.readFile(join(outputDir, manifestPath), 'utf8'))
  if (manifest?.generation !== result?.generation || !/^generations\/[a-z0-9]+$/i.test(manifest.generation)) {
    throw new Error('Stage 1 A3 active manifest is invalid')
  }
  const generationRoot = join(outputDir, 'automated/A3', manifest.generation)
  const paths = (await deps.readdir(generationRoot, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(generationRoot, join(entry.parentPath, entry.name)))
  const generated = await Promise.all(paths.map(async (path) => [
    `automated/A3/${manifest.generation}/${path}`, await deps.readFile(join(generationRoot, path), 'utf8'),
  ]))
  const reported = generated.filter(([path]) => !path.endsWith('/rebuild-report.json'))
  const reportPaths = Object.keys(result.artifactHashes ?? {}).sort()
  const expected = reported.map(([path]) => path.replace(`automated/A3/${manifest.generation}/`, '')).sort()
  if (!sameKeys(reportPaths, expected) || reported.some(([path, text]) => result.artifactHashes[path.replace(`automated/A3/${manifest.generation}/`, '')] !== sha256(text))) {
    throw new Error('Stage 1 A3 artifact hashes are incomplete or drifted')
  }
  return [[manifestPath, await deps.readFile(join(outputDir, manifestPath), 'utf8')], ...generated]
}

export async function validateStage1Evidence(outputDir, commit, overrides = {}) {
  const deps = { readFile, readdir, candidateCommitAuthoredAt, supportRegistryPath: new URL('../../config/support-actors.json', import.meta.url), ...overrides }
  const entries = await Promise.all(stage1ArtifactPaths().map(async (path) => [path, await deps.readFile(join(outputDir, path), 'utf8')]))
  const files = Object.fromEntries(entries)
  const parse = (path) => JSON.parse(files[path])
  const [a1v, a1, a2, a3, a4, a5, candidates, reconciliation, approval, decision, registry] = [
    parse('automated/A1/vitest.json'), parse('automated/A1/result.json'), parse('automated/A2/vitest.json'), parse('automated/A3/result.json'), parse('automated/A4/vitest.json'), parse('automated/A5/result.json'), parse('eyeball/E1/candidate-customer-issues.json'), parse('eyeball/E1/reconciliation.json'), parse('approvals/support-actor-allowlist.json'), parse('approvals/case-status-semantic-decision.json'), JSON.parse(await deps.readFile(deps.supportRegistryPath, 'utf8')),
  ]
  const authoredAt = await deps.candidateCommitAuthoredAt(commit)
  const support = validateSupportActorApproval({ registry, approval, expectedCandidateCommit: commit, candidateAuthoredAt: authoredAt })
  const caseStatus = validateCaseStatusSemanticDecision({ decision, expectedCandidateCommit: commit, candidateAuthoredAt: authoredAt })
  const bindings = Object.freeze({
    A2: exactVitestBinding({ id: 'A2', payload: a2, text: files['automated/A2/vitest.json'], commit, authoredAt }),
    A4: exactVitestBinding({ id: 'A4', payload: a4, text: files['automated/A4/vitest.json'], commit, authoredAt }),
  })
  const deferred = decision?.decision === 'deferred' && decision.fieldName === 'caseStatusCandidate' && caseStatus.fieldBound
  const candidateKeysInRoster = candidates?.candidates?.map(({ key }) => key) ?? []
  const reconciliationKeys = reconciliation?.records?.map(({ issueKey }) => issueKey) ?? []
  const e1Hashes = [
    `candidateJsonSha256: ${sha256(files['eyeball/E1/candidate-customer-issues.json'])}`,
    `reconciliationJsonSha256: ${sha256(files['eyeball/E1/reconciliation.json'])}`,
  ]
  const markdownValid = stage1ArtifactPaths().filter((path) => path.endsWith('.md')).every((path) =>
    validMarkdownBytes(files[path]) && files[path].includes(`commit: ${commit}`) && e1Hashes.every((hash) => files[path].includes(hash)))
  const e1Fresh = Number.isFinite(Date.parse(reconciliation?.generatedAt)) &&
    Date.parse(reconciliation.generatedAt) >= Date.parse(authoredAt)
  const candidateValid = exactKeys(candidates, ['commit', 'candidates']) && validCommit(commit) &&
    Array.isArray(candidates.candidates) && candidates.candidates.length > 0 && candidates.commit === commit &&
    candidates.candidates.every((row) => validCandidate(row, commit)) && reconciliation.issueCount === candidates.candidates.length &&
    Array.isArray(reconciliation.projects) && JSON.stringify(reconciliation.projects) === JSON.stringify(projects) &&
    reconciliation.records?.length === reconciliation.issueCount && sameKeys(candidateKeysInRoster, reconciliationKeys) &&
    new Set(candidateKeysInRoster).size === candidateKeysInRoster.length && new Set(reconciliationKeys).size === reconciliationKeys.length
  const requiredIds = Array.isArray(a1.requiredAssertionIds) && a1.requiredAssertionIds.length >= 6 &&
    a1.requiredAssertionIds.every((id) => a1v.testResults?.flatMap((suite) => suite.assertionResults ?? []).some((item) => item.fullName === id && item.status === 'passed'))
  const ok = success(a1v) && success(a2) && success(a4) && a1.commit === commit && a1.excludedProjectAcceptedCount === 0 && requiredIds &&
    a3.commit === commit && a3.policyVersions?.new === 'customer-defect-source-v2' && a3.excludedProjectRecordCount === 0 && a3.replayMismatchCount === 0 &&
    a3.schemaVersion === 'customer-defect-triage/source-rebuild-report/v1' && Number.isInteger(a3.sourceRecordCount) && a3.sourceRecordCount >= 0 &&
    validArtifactHashes(a3.artifactHashes) && validHighWaterMarks(a3.highWaterMarks) &&
    a5.commit === commit && a5.allowlistApproved === true && a5.activeSupportAccountCount > 0 && a5.registryHash === support.registryHash && a5.caseStatusLabelFailClosed === true &&
    support.approved && hashSupportActorRegistry(registry) === support.registryHash && (caseStatus.approved || (deferred && caseStatus.fresh)) &&
    markdownValid && e1Fresh && candidateValid && reconciliation.commit === commit && reconciliation.mismatchCount === 0 && reconciliation.excludedProjectCount === 0
  if (!ok) throw new Error('Stage 1 evidence closure is malformed, stale, or not approved')
  const dynamic = await dynamicA3Artifacts({ outputDir, result: a3, deps })
  const artifactHashes = Object.fromEntries([...entries, ...dynamic].map(([path, text]) => [path, sha256(text)]).sort(([a], [b]) => a.localeCompare(b)))
  return Object.freeze({ artifactHashes, bindings })
}
