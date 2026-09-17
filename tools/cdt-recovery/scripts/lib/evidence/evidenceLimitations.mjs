import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { canonicalValueDigest } from '../contract/dispatch.mjs'
import { validateAttemptSources } from './evidenceLimitationAttempts.mjs'

const HASH = /^[a-f0-9]{64}$/
const EXPECTED_POLICIES = [
  ['A7.2', 'A7.2', 'failed'],
  ['D7-LIVE', 'A7.3', 'unavailable'],
  ['D7-LIVE', 'E7.1', 'live-unavailable'],
]
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const safePath = value => typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value)
  && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
const same = (left, right) => canonicalValueDigest(left) === canonicalValueDigest(right)
const issue = (evidenceId, expected, actual) => ({
  code: 'INVALID_EVIDENCE_LIMITATION', requirementId: null, evidenceId, expected, actual,
})
const artifactValid = value => isObject(value) && safePath(value.path) && HASH.test(value.sha256 ?? '')
const refs = policy => [policy?.decisionArtifact, ...(policy?.sourceAttempts ?? []),
  ...(policy?.requiredTestsProof ? [policy.requiredTestsProof.receipt, policy.requiredTestsProof.report] : [])]
const acceptanceRefs = policy => refs(policy).map(({ path, sha256 }) => ({ path, sha256 }))
const projection = policy => ({
  decisionId: policy.decisionId, stageId: policy.stageId, evidenceId: policy.evidenceId,
  technicalStatus: policy.technicalStatus, decisionSha256: policy.decisionArtifact.sha256,
  sourceAttemptSha256s: policy.sourceAttempts.map(row => row.sha256),
  requiredTestsProofSha256s: policy.requiredTestsProof
    ? [policy.requiredTestsProof.receipt.sha256, policy.requiredTestsProof.report.sha256] : [],
  rawIssueDigest: policy.rawIssueDigest,
})

const policyShapeValid = policy => isObject(policy)
  && policy.schema === 'cdt-stage-evidence-limitation/v1'
  && policy.stageId === '7'
  && EXPECTED_POLICIES.some(([decisionId, evidenceId, status]) => decisionId === policy.decisionId
    && evidenceId === policy.evidenceId && status === policy.technicalStatus)
  && Number.isInteger(policy.exitCode) && policy.exitCode !== 0
  && refs(policy).every(artifactValid)
  && Array.isArray(policy.sourceAttempts) && policy.sourceAttempts.length === 2
  && Array.isArray(policy.rawIssues) && policy.rawIssues.length > 0
  && policy.rawIssueDigest === canonicalValueDigest(policy.rawIssues)
  && (policy.evidenceId === 'A7.2' ? isObject(policy.requiredTestsProof) : policy.requiredTestsProof === undefined)
  && (policy.evidenceId !== 'E7.1' || (policy.realInstanceAcceptance === false
    && policy.e71Accepted === false && policy.servedIdentity === null))

export const validateEvidenceLimitPolicies = (policies, stageId) => {
  if (policies === undefined) return []
  const expected = String(stageId) === '7' ? EXPECTED_POLICIES.map(([, evidenceId]) => evidenceId) : []
  const ids = Array.isArray(policies) ? policies.map(row => row?.evidenceId) : null
  const valid = Array.isArray(policies) && same(ids, expected) && policies.every(policyShapeValid)
  return valid ? [] : [issue(null, { stageId: String(stageId), evidenceIds: expected }, policies)]
}

const loadArtifact = (ref, readArtifact) => {
  if (!artifactValid(ref)) return { value: null, valid: false }
  try {
    const bytes = readArtifact(ref.path)
    const valid = bytes !== null && bytes !== undefined
      && createHash('sha256').update(bytes).digest('hex') === ref.sha256
    return { value: valid ? JSON.parse(Buffer.from(bytes).toString('utf8')) : null, valid }
  } catch { return { value: null, valid: false } }
}

const decisionValid = (policy, loaded) => {
  const expected = policy.decisionId === 'A7.2' ? 'accepted-with-evidence-limit' : 'served-acceptance-open'
  const value = loaded.get(policy.decisionArtifact.path)
  return value?.schema === 'cdt-stage7-user-decision/v1'
    && typeof value.userDecisionRef === 'string' && value.userDecisionRef.length > 0
    && value.decisions?.[policy.decisionId] === expected
}
const rawLogsValid = (summary, readArtifact, exitCode) => Array.isArray(summary?.runs)
  && summary.runs.length > 0 && new Set(summary.runs.map(run => run?.id)).size === summary.runs.length
  && summary.runs.every(run => {
    if (!/^run-\d+$/.test(run?.id ?? '') || run.exitCode !== exitCode
      || !HASH.test(run.stdoutSha256 ?? '') || !HASH.test(run.stderrSha256 ?? '')) return false
    try {
      const stdout = readArtifact(`npm-test/${run.id}/stdout.txt`)
      const stderr = readArtifact(`npm-test/${run.id}/stderr.txt`)
      return createHash('sha256').update(stdout).digest('hex') === run.stdoutSha256
        && createHash('sha256').update(stderr).digest('hex') === run.stderrSha256
    } catch { return false }
  })
const attemptValid = (policy, loaded, row, readArtifact) => {
  const first = loaded.get(policy.sourceAttempts[0].path)
  const second = loaded.get(policy.sourceAttempts[1].path)
  const automatedIssue = exitCode => [{ code: 'AUTOMATED_ATTEMPT_EXIT_NONZERO', requirementId: null,
    evidenceId: policy.evidenceId, expected: 0, actual: exitCode }]
  if (policy.evidenceId === 'A7.2') {
    return validateAttemptSources({ policy, attempts: [first, second] })
      && same(policy.rawIssues, automatedIssue(policy.exitCode))
      && rawLogsValid(first, readArtifact, policy.exitCode)
  }
  if (policy.evidenceId === 'A7.3') return validateAttemptSources({ policy, attempts: [first, second] })
    && same(policy.rawIssues, automatedIssue(first?.exitCode))
  return validateAttemptSources({ policy, attempts: [first, second] }) && same(first, row?.rawCapture)
}
const sourceProofValid = (receipt, readRepositoryBytes) => Array.isArray(receipt?.sourceFiles)
  && receipt.sourceFiles.length > 0 && typeof readRepositoryBytes === 'function'
  && receipt.sourceFiles.every(ref => {
    if (!artifactValid(ref)) return false
    try {
      const bytes = readRepositoryBytes(ref.path)
      return bytes !== null && bytes !== undefined
        && createHash('sha256').update(bytes).digest('hex') === ref.sha256
    } catch { return false }
  })
const proofValid = (policy, loaded, stage, readRepositoryBytes) => {
  if (!policy.requiredTestsProof) return true
  const proof = policy.requiredTestsProof
  const receipt = loaded.get(proof.receipt.path)
  const report = loaded.get(proof.report.path)
  const assertions = (report?.testResults ?? []).flatMap(row => row?.assertionResults ?? [])
  const expected = proof.expectedTests
  const stageExpected = stage?.automated?.find(row => row?.id === 'A7.2')?.expectedTests
  const receiptTitles = (receipt?.expectedTitles ?? []).map(row => row?.expectedTitle)
  return Array.isArray(expected) && expected.length > 0 && new Set(expected).size === expected.length
    && same(expected, stageExpected)
    && receipt?.exitCode === 0 && receipt?.allMandatoryPassed === true
    && receipt?.reportSha256 === proof.report.sha256 && same(receiptTitles, expected)
    && report?.success === true && report?.numFailedTests === 0 && report?.numPendingTests === 0
    && expected.every(title => assertions.filter(row => row?.title === title).length === 1
      && assertions.find(row => row?.title === title)?.status === 'passed')
    && sourceProofValid(receipt, readRepositoryBytes)
}
const rowValid = (row, policy, loaded, stage, readArtifact, readRepositoryBytes) => row?.evidenceId === policy.evidenceId
  && (row.technicalStatus === undefined || row.technicalStatus === policy.technicalStatus)
  && same(row.acceptedLimitation, policy)
  && (row.acceptanceRefs === undefined || same(row.acceptanceRefs, acceptanceRefs(policy)))
  && policy.rawIssueDigest === canonicalValueDigest(policy.rawIssues)
  && (row.rawIssues === undefined || same(row.rawIssues, policy.rawIssues))
  && decisionValid(policy, loaded) && attemptValid(policy, loaded, row, readArtifact)
  && proofValid(policy, loaded, stage, readRepositoryBytes)

const validateRow = ({ row, policy, readArtifact, stage, readRepositoryBytes }) => {
  if (!policy || !policyShapeValid(policy)) return { accepted: null, issues: [issue(row?.evidenceId, 'declared exact policy', row?.acceptedLimitation)] }
  const loaded = new Map()
  const artifactsValid = refs(policy).every(ref => {
    const result = loadArtifact(ref, readArtifact)
    if (result.valid) loaded.set(ref.path, result.value)
    return result.valid
  })
  const valid = artifactsValid && rowValid(row, policy, loaded, stage, readArtifact, readRepositoryBytes)
  return valid ? { accepted: projection(policy), issues: [] }
    : { accepted: null, issues: [issue(policy.evidenceId, policy, row?.acceptedLimitation)] }
}

export const validateAcceptedEvidenceLimitations = ({ stage, rows, readArtifact, readRepositoryBytes }) => {
  const policies = stage?.evidenceLimitPolicies
  const policyIssues = validateEvidenceLimitPolicies(policies, stage?.id)
  const claims = (Array.isArray(rows) ? rows : []).filter(row => row?.acceptedLimitation !== undefined)
  const declared = Array.isArray(policies) ? policies : []
  const unknown = claims.filter(row => !declared.some(policy => policy?.evidenceId === row?.evidenceId))
  const duplicates = declared.filter(policy => claims.filter(row => row?.evidenceId === policy.evidenceId).length > 1)
  const selected = declared.flatMap(policy => {
    const matches = claims.filter(row => row?.evidenceId === policy.evidenceId)
    return matches.length === 1 ? [{ row: matches[0], policy }] : []
  })
  const outcomes = selected.map(value => validateRow({ ...value, readArtifact, stage, readRepositoryBytes }))
  const claimIssues = [...unknown, ...duplicates].map(value => issue(value?.evidenceId,
    'one declared evidence limitation claim', value))
  const issues = [...policyIssues, ...claimIssues, ...outcomes.flatMap(outcome => outcome.issues)]
  return { valid: issues.length === 0,
    acceptedLimitations: outcomes.flatMap(outcome => outcome.accepted ? [outcome.accepted] : []), issues }
}
