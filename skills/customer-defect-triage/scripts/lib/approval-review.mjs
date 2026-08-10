import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { resolveCaseStatusSemanticDecision, validateSupportActorApproval } from './source-approvals.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

const caseStatusFailClosed = (decision) => {
  const semantic = resolveCaseStatusSemanticDecision(decision)
  return semantic.approved || (decision?.decision === 'deferred' &&
    decision?.fieldName === 'caseStatusCandidate' && semantic.fieldBound)
}

export async function reviewSourceApprovals(options, overrides = {}) {
  const deps = { readJson, mkdir, writeFile, rename, nonce: randomUUID, ...overrides }
  const [registry, approval, caseStatusDecision] = await Promise.all([
    deps.readJson(options.supportAllowlistPath), deps.readJson(options.supportApprovalPath), deps.readJson(options.caseStatusDecisionPath),
  ])
  const support = validateSupportActorApproval({ registry, approval })
  const caseStatusLabelFailClosed = caseStatusFailClosed(caseStatusDecision)
  const approved = support.approved && caseStatusLabelFailClosed &&
    (!options.approvedBy || approval.approvedBy === options.approvedBy)
  const report = { schemaVersion: 1, approved, approvedBy: options.approvedBy, supportAllowlistApproved: support.approved, activeSupportAccountCount: support.activeAccountIds.length, registryHash: support.registryHash, caseStatusLabelFailClosed }
  await deps.mkdir(options.outputDir, { recursive: true })
  const reportPath = join(options.outputDir, 'source-approvals-review.md')
  const temporaryPath = `${reportPath}.${deps.nonce()}.tmp`
  await deps.writeFile(temporaryPath, ['# Stage 1 Source Approvals Review', '', `- Support allowlist approved: ${support.approved}`, `- Active support account count: ${support.activeAccountIds.length}`, `- Registry hash: ${support.registryHash}`, `- Case Status label fail closed: ${caseStatusLabelFailClosed}`, `- Decision: ${approved ? 'approved' : 'NEEDS_CONTEXT'}`, ''].join('\n'), 'utf8')
  await deps.rename(temporaryPath, reportPath)
  return { ...report, reportPath }
}

export async function verifySourceApprovals(options, overrides = {}) {
  const result = await reviewSourceApprovals({ ...options, approvedBy: null }, overrides)
  const reportPath = join(options.outputDir, 'result.json')
  const commit = overrides.currentCommit?.() ?? 'unbound'
  const content = `${JSON.stringify({ commit, allowlistApproved: result.supportAllowlistApproved, activeSupportAccountCount: result.activeSupportAccountCount, registryHash: result.registryHash, caseStatusLabelFailClosed: result.caseStatusLabelFailClosed }, null, 2)}\n`
  if (!result.approved) throw new Error('Support allowlist or Case Status decision is not approved fail-closed evidence')
  await (overrides.mkdir ?? mkdir)(options.outputDir, { recursive: true })
  const temporaryPath = `${reportPath}.${(overrides.nonce ?? randomUUID)()}.tmp`
  await (overrides.writeFile ?? writeFile)(temporaryPath, content, 'utf8')
  await (overrides.rename ?? rename)(temporaryPath, reportPath)
  return { ...result, reportPath }
}
