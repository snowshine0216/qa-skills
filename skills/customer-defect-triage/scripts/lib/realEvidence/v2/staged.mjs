import { canonicalJson } from '../../canonical-json.mjs'
import { sha256 } from '../../sha256.mjs'
import { validRateAuthority } from './rateAuthority.mjs'
import { validV2Prompt } from './bundle.mjs'
import { createManifest, createResume, createSanitization, manifestHash, validAuthority, validDispatch, validJoin, validManifest, validResult, validResume, validSanitization, validStreamCommitment } from './publication.mjs'

const streams = Object.freeze(['trace', 'cost', 'journal'])
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const version = (authority) => ['v7', 'v6', 'v5', 'v4', 'v3'].includes(authority?.amendment?.version?.slice(-2)) ? authority.amendment.version.slice(-2) : 'v2'
const descriptor = (value) => exact(value, ['schemaVersion', 'authority']) && value.schemaVersion === `customer-defect-triage/stage-2-amendment-authority/${version(value.authority)}` && validAuthority(value.authority)
const rateBound = (authority, rate) => validRateAuthority(rate.value) && rate.blob === authority.rateAuthority.blob && sha256(canonicalJson(rate.value)) === authority.rateAuthority.sha256

export const prepareDocument = ({ descriptor: value, source, rate }) => {
  if (!descriptor(value) || !source || source.artifactBytes === undefined || sha256(source.artifactBytes) !== value.authority.a2PromptArtifact.sha256 || !rateBound(value.authority, rate)) throw new Error('REAL_E2_AMENDMENT_AUTHORITY_REQUIRED')
  let artifact
  try { artifact = JSON.parse(source.artifactBytes) } catch { throw new Error('REAL_E2_SOURCE_EVIDENCE_MISSING') }
  if (source.candidateCommit !== value.authority.candidateCommit || source.candidateTree !== value.authority.candidateTree ||
    artifact.candidateCommit !== source.candidateCommit || artifact.candidateTree !== source.candidateTree ||
    artifact.promptHash !== source.promptHash || canonicalJson(artifact.promptInput) !== canonicalJson(source.input) || !hash(source.promptHash) || !validV2Prompt(artifact.promptInput)) {
    throw new Error('REAL_E2_SOURCE_EVIDENCE_MISSING')
  }
  const requestHash = sha256(canonicalJson({ promptHash: source.promptHash, promptInput: source.input, provider: 'codex', model: 'gpt-5.6-terra', reasoning: 'medium' }))
  const acceptedEvidenceIds = artifact.acceptedEvidenceIds
  if (canonicalJson(acceptedEvidenceIds) !== canonicalJson(source.input?.evidence?.map(({ evidenceId }) => evidenceId))) {
    throw new Error('REAL_E2_SOURCE_EVIDENCE_MISSING')
  }
  return createManifest({ authority: value.authority, promptHash: source.promptHash, requestHash, issueKey: source.record.issueKey, acceptedEvidenceIds })
}

const join = (stream, record, receipt, authority) => ({ schemaVersion: `customer-defect-triage/real-e2-stream-join/${version(authority)}`, stream, record, receipt })
export const resumeDocuments = ({ manifest, dispatch, result, durable, rate }) => {
  if (!validManifest(manifest) || !validDispatch(dispatch, manifest) || !validResult(result, manifest, dispatch) || !rateBound(manifest.authority, rate)) throw new Error('REAL_E2_INVALID_DISPATCH')
  const joins = Object.fromEntries(streams.map((stream) => [stream, join(stream, durable[stream]?.record, durable[stream]?.receipt, manifest.authority)]))
  if (!streams.every((stream) => validJoin(joins[stream], stream, manifest, result, rate.value)) || !validStreamCommitment(dispatch, joins)) throw new Error('REAL_E2_INVALID_DURABLE_STREAM')
  const resume = createResume(manifest, dispatch, result, joins)
  const documents = { 'manifest.json': manifest, 'dispatch-receipt.json': dispatch, 'validated-result.json': result,
    'resume-receipt.json': resume, 'trace-join.json': joins.trace, 'cost-join.json': joins.cost, 'journal-join.json': joins.journal }
  return { ...Object.fromEntries(Object.entries(documents).slice(3)), 'sanitization-result.json': createSanitization(manifest, documents) }
}

export const verificationDocument = ({ files, rate }) => {
  const manifest = files['manifest.json'], dispatch = files['dispatch-receipt.json'], result = files['validated-result.json']
  const joins = Object.fromEntries(streams.map((stream) => [stream, files[`${stream}-join.json`]]))
  if (!validManifest(manifest) || !validDispatch(dispatch, manifest) || !validResult(result, manifest, dispatch) || !rateBound(manifest.authority, rate) ||
    !streams.every((stream) => validJoin(joins[stream], stream, manifest, result, rate.value)) || !validStreamCommitment(dispatch, joins) || !validResume(files['resume-receipt.json'], manifest, dispatch, result, joins) || !validSanitization(files['sanitization-result.json'], manifest, Object.fromEntries(['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json'].map((name) => [name, files[name]])))) throw new Error('REAL_E2_INVALID_ARTIFACT')
  const names = ['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json', 'sanitization-result.json']
  return { schemaVersion: `customer-defect-triage/real-e2-verification/${version(manifest.authority)}`, status: 'green', manifestHash: manifestHash(manifest), attemptId: manifest.attemptId,
    streamRecordHashes: Object.fromEntries(streams.map((stream) => [stream, joins[stream].receipt.recordHash])), fileHashes: Object.fromEntries(names.map((name) => [name, sha256(canonicalJson(files[name]))])) }
}

export const approvalDocument = (verification, approvedBy) => {
  const approvalVersion = verification?.schemaVersion?.replace('customer-defect-triage/real-e2-verification/', '')
  if (approvedBy !== 'xuyin' || !exact(verification, ['schemaVersion', 'status', 'manifestHash', 'attemptId', 'streamRecordHashes', 'fileHashes']) || !['v2', 'v3', 'v4', 'v5', 'v6', 'v7'].includes(approvalVersion) || verification.status !== 'green') throw new Error('REAL_E2_APPROVAL_REJECTED')
  return { schemaVersion: `customer-defect-triage/real-e2-approval/${approvalVersion}`, status: 'approved', approvedBy, manifestHash: verification.manifestHash, attemptId: verification.attemptId, verificationSha256: sha256(canonicalJson(verification)) }
}

export const validFinalV2Package = ({ files, rate }) => {
  const manifest = files?.['manifest.json'], verification = files?.['verification.json'], approval = files?.['approval.json']
  if (!verification || !approval) return false
  try {
    const rebuilt = verificationDocument({ files, rate })
    return canonicalJson(rebuilt) === canonicalJson(verification) && exact(approval, ['schemaVersion', 'status', 'approvedBy', 'manifestHash', 'attemptId', 'verificationSha256']) &&
      approval.schemaVersion === `customer-defect-triage/real-e2-approval/${version(manifest.authority)}` && approval.status === 'approved' && approval.approvedBy === 'xuyin' &&
      approval.manifestHash === verification.manifestHash && approval.attemptId === verification.attemptId && approval.verificationSha256 === sha256(canonicalJson(verification))
  } catch { return false }
}
