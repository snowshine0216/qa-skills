import { canonicalJson } from '../../canonical-json.mjs'
import { sha256 } from '../../sha256.mjs'
import { V2_REQUEST_LIMITS, V2_RESULT_CONTRACT } from './bundle.mjs'

export const V2_FILES = Object.freeze(['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json', 'sanitization-result.json', 'verification.json', 'approval.json'])
export const SANITIZATION_SCANNED_FILES = Object.freeze(['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json'])

const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const oid = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const text = (value) => typeof value === 'string' && value.length > 0
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const paths = (version = 'v2') => Object.freeze(Object.fromEntries(V2_FILES.map((name) => [name.replace('.json', '').replaceAll('-', '_'), `gates/stage-2/attempts/${version}/real/E2/${name}`])))
const version = (authority) => authority?.amendment?.version?.replace('stage-2-trust-amendment/', '') === 'v7' ? 'v7'
  : authority?.amendment?.version?.replace('stage-2-trust-amendment/', '') === 'v6' ? 'v6'
  : authority?.amendment?.version?.replace('stage-2-trust-amendment/', '') === 'v5' ? 'v5'
  : authority?.amendment?.version?.replace('stage-2-trust-amendment/', '') === 'v4' ? 'v4'
  : authority?.amendment?.version?.replace('stage-2-trust-amendment/', '') === 'v3' ? 'v3' : 'v2'
const schema = (name, authority) => `customer-defect-triage/real-e2-${name}/${version(authority)}`

export const validAuthority = (value) => exact(value, ['amendment', 'candidateCommit', 'candidateTree', 'a2PromptArtifact', 'versionBundle', 'rateAuthority']) &&
  exact(value.amendment, ['version', 'seal', 'successorCommit', 'successorTree']) &&
  ((value.amendment.version === 'stage-2-trust-amendment/v1' && value.amendment.seal?.path === 'gates/stage-2/trust-amendment/seal.json')
    || (value.amendment.version === 'stage-2-trust-amendment/v2' && value.amendment.seal?.path === 'gates/stage-2/trust-amendments/v2/seal.json')
    || ['v3', 'v4', 'v5', 'v6', 'v7'].includes(version(value)) && value.amendment.seal?.path === `gates/stage-2/trust-amendments/${version(value)}/seal.json`) &&
  exact(value.amendment.seal, ['path', 'sha256']) && hash(value.amendment.seal.sha256) &&
  oid(value.amendment.successorCommit) && oid(value.amendment.successorTree) && oid(value.candidateCommit) && oid(value.candidateTree) &&
  exact(value.a2PromptArtifact, ['path', 'sha256']) && ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7'].includes(version(value)) && value.a2PromptArtifact.path === `gates/stage-2/attempts/${version(value)}/automated/A2/sanitized-observation-evidence.json` && hash(value.a2PromptArtifact.sha256) &&
  exact(value.versionBundle, ['id', 'sha256']) && hash(value.versionBundle.id) && hash(value.versionBundle.sha256) &&
  exact(value.rateAuthority, ['path', 'blob', 'sha256']) && text(value.rateAuthority.path) && oid(value.rateAuthority.blob) && hash(value.rateAuthority.sha256)

const requested = ({ promptHash, requestHash, issueKey, acceptedEvidenceIds }) => ({ runId: `real-${requestHash.slice(0, 16)}`, issueFingerprint: sha256(canonicalJson({ issueKey, promptHash })), issueKey, lifecycleGeneration: 1,
  attemptId: `attempt-${requestHash.slice(0, 16)}`, retryOfAttemptId: null, provider: 'codex', model: 'gpt-5.6-terra', reasoning: 'medium', limits: V2_REQUEST_LIMITS, promptHash, requestHash, acceptedEvidenceIds, sourceKind: 'real_outer_orchestrator' })

export const createManifest = ({ authority, promptHash, requestHash, issueKey, acceptedEvidenceIds }) => ({ schemaVersion: schema('manifest', authority), authority: structuredClone(authority), ...requested({ promptHash, requestHash, issueKey, acceptedEvidenceIds }), declaredOutputs: paths(version(authority)) })

const bodyFreeId = (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(value)
const validRequested = (value) => exact(value, ['runId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'attemptId', 'retryOfAttemptId', 'provider', 'model', 'reasoning', 'limits', 'promptHash', 'requestHash', 'acceptedEvidenceIds', 'sourceKind']) &&
  ['runId', 'issueFingerprint', 'issueKey', 'attemptId', 'provider', 'model', 'reasoning', 'promptHash', 'requestHash', 'sourceKind'].every((key) => text(value[key])) && hash(value.issueFingerprint) && hash(value.promptHash) && hash(value.requestHash) &&
  value.lifecycleGeneration === 1 && value.retryOfAttemptId === null && value.provider === 'codex' && value.model === 'gpt-5.6-terra' && value.reasoning === 'medium' && value.sourceKind === 'real_outer_orchestrator' && canonicalJson(value.limits) === canonicalJson(V2_REQUEST_LIMITS) && Array.isArray(value.acceptedEvidenceIds) && value.acceptedEvidenceIds.length > 0 && new Set(value.acceptedEvidenceIds).size === value.acceptedEvidenceIds.length && value.acceptedEvidenceIds.every(bodyFreeId)

export const validManifest = (value) => exact(value, ['schemaVersion', 'authority', 'runId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'attemptId', 'retryOfAttemptId', 'provider', 'model', 'reasoning', 'limits', 'promptHash', 'requestHash', 'acceptedEvidenceIds', 'sourceKind', 'declaredOutputs']) &&
  value.schemaVersion === schema('manifest', value.authority) && validAuthority(value.authority) &&
  validRequested(Object.fromEntries(['runId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'attemptId', 'retryOfAttemptId', 'provider', 'model', 'reasoning', 'limits', 'promptHash', 'requestHash', 'acceptedEvidenceIds', 'sourceKind'].map((key) => [key, value[key]]))) && canonicalJson(value.declaredOutputs) === canonicalJson(paths(version(value.authority)))

export const manifestHash = (manifest) => sha256(canonicalJson(manifest))
export const v2OutputPaths = () => structuredClone(paths())

const actualKeys = Object.freeze(['modelCallId', 'timestamps', 'timing', 'tokens'])
const streamKeys = Object.freeze(['schemaVersion', 'stream', 'manifestHash', 'runId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'attemptId', 'retryOfAttemptId', 'provider', 'model', 'reasoning', 'limits', 'promptHash', 'requestHash', 'acceptedEvidenceIds', 'sourceKind', ...actualKeys, 'resultHash', 'recordIdentity', 'payload', 'cost'])
const timeKeys = Object.freeze(['startedAt', 'endedAt'])
const timingKeys = Object.freeze(['queuedMs', 'executionElapsedMs', 'resumeElapsedMs', 'totalElapsedMs'])
const tokenKeys = Object.freeze(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'])
const token = (value) => exact(value, ['value', 'reason', 'source']) && ((Number.isSafeInteger(value.value) && value.value >= 0 && value.reason === null && ['provider_usage', 'adapter_measurement'].includes(value.source)) || (value.value === null && text(value.reason) && value.source === 'unavailable'))
const actual = (value) => exact(value, actualKeys) && text(value.modelCallId) &&
  exact(value.timestamps, timeKeys) && Object.values(value.timestamps).every((item) => text(item) && !Number.isNaN(Date.parse(item))) &&
  exact(value.timing, timingKeys) && Object.values(value.timing).every((item) => Number.isSafeInteger(item) && item >= 0) && value.timing.totalElapsedMs === value.timing.queuedMs + value.timing.executionElapsedMs + value.timing.resumeElapsedMs &&
  exact(value.tokens, tokenKeys) && Object.values(value.tokens).every(token)
const actualFrom = (value) => Object.fromEntries(actualKeys.map((key) => [key, value[key]]))
const sameActual = (left, right) => canonicalJson(actualFrom(left)) === canonicalJson(actualFrom(right))
const streams = Object.freeze(['trace', 'cost', 'journal'])
const streamHashes = (joins) => Object.fromEntries(streams.map((stream) => [stream, joins?.[stream]?.receipt?.recordHash]))
const validStreamHashes = (value) => exact(value, streams) && streams.every((stream) => hash(value[stream]))
const attestationPayload = (manifest, value) => ({ candidateCommit: manifest.authority.candidateCommit,
  candidateTree: manifest.authority.candidateTree, attemptId: manifest.attemptId, requestSha256: manifest.requestHash,
  manifestHash: manifestHash(manifest), ...actualFrom(value), resultHash: value.externalDispatchAuthority?.payload?.resultHash,
  streamRecordHashes: value.externalDispatchAuthority?.payload?.streamRecordHashes })
const validAttestation = (value, manifest, dispatch) => exact(value, ['schemaVersion', 'algorithm', 'keyId', 'payload', 'signature']) &&
  value.schemaVersion === 'customer-defect-triage/outer-dispatch-attestation/v1' && value.algorithm === 'sshsig-ed25519' && text(value.keyId) &&
  exact(value.payload, ['candidateCommit', 'candidateTree', 'attemptId', 'requestSha256', 'manifestHash', ...actualKeys, 'resultHash', 'streamRecordHashes']) && hash(value.payload.manifestHash) && hash(value.payload.resultHash) && validStreamHashes(value.payload.streamRecordHashes) &&
  canonicalJson(value.payload) === canonicalJson(attestationPayload(manifest, dispatch)) && /^[A-Za-z0-9+/]+={0,2}$/.test(value.signature ?? '')
const requestedFrom = (manifest) => Object.fromEntries(['runId', 'issueFingerprint', 'issueKey', 'lifecycleGeneration', 'attemptId', 'retryOfAttemptId', 'provider', 'model', 'reasoning', 'limits', 'promptHash', 'requestHash', 'acceptedEvidenceIds', 'sourceKind'].map((key) => [key, manifest[key]]))
const exactRequested = (value, manifest) => canonicalJson(Object.fromEntries(Object.keys(requestedFrom(manifest)).map((key) => [key, value[key]]))) === canonicalJson(requestedFrom(manifest))

export const validDispatch = (value, manifest) => exact(value, ['schemaVersion', 'manifestHash', ...Object.keys(requestedFrom(manifest)), ...actualKeys, 'externalDispatchAuthority']) &&
  value.schemaVersion === schema('dispatch-receipt', manifest.authority) && value.manifestHash === manifestHash(manifest) && exactRequested(value, manifest) && actual(Object.fromEntries(actualKeys.map((key) => [key, value[key]]))) &&
  validAttestation(value.externalDispatchAuthority, manifest, value)

const validObservation = (value) => exact(value, ['evidenceId', 'outcome', 'confidence']) && bodyFreeId(value.evidenceId) && V2_RESULT_CONTRACT.outcomes.includes(value.outcome) && Number.isFinite(value.confidence) && value.confidence >= 0 && value.confidence <= 1
const resultPayload = (value) => ({ terminalDisposition: value.terminalDisposition, observations: value.observations, unresolvedQuestions: value.unresolvedQuestions })
const validResultPayload = (value, manifest) => value.terminalDisposition === V2_RESULT_CONTRACT.terminalDisposition && Array.isArray(value.observations) && value.observations.length > 0 &&
  new Set(value.observations.map(({ evidenceId }) => evidenceId)).size === value.observations.length &&
  value.observations.every((item) => validObservation(item) && manifest.acceptedEvidenceIds.includes(item.evidenceId)) &&
  canonicalJson(value.unresolvedQuestions) === canonicalJson(V2_RESULT_CONTRACT.unresolvedQuestions)
export const validResult = (value, manifest, dispatch) => exact(value, ['schemaVersion', 'manifestHash', 'dispatchReceiptHash', ...Object.keys(requestedFrom(manifest)), ...actualKeys, 'terminalDisposition', 'observations', 'unresolvedQuestions', 'resultHash']) &&
  value.schemaVersion === schema('validated-result', manifest.authority) && value.manifestHash === manifestHash(manifest) && value.dispatchReceiptHash === sha256(canonicalJson(dispatch)) &&
  exactRequested(value, manifest) && actual(actualFrom(value)) && sameActual(value, dispatch) && validResultPayload(value, manifest) && value.resultHash === sha256(canonicalJson(resultPayload(value))) && dispatch.externalDispatchAuthority.payload.resultHash === value.resultHash

const unavailable = (rate) => ({ pricingStatus: 'unavailable', estimatedCostUsd: null, billedCostUsd: null, reason: rate.pricingReason })
const validIdentity = (value) => exact(value, ['path', 'writer', 'recordSha256']) && text(value.path) && text(value.writer) && hash(value.recordSha256)
const validStreamPayload = (stream, value, result, rate) => stream === 'trace' ? exact(value, ['outputSha256']) && value.outputSha256 === result.resultHash :
  stream === 'cost' ? exact(value, ['tokenMeasurements', 'rateAuthoritySha256']) && canonicalJson(value.tokenMeasurements) === canonicalJson(result.tokens) && value.rateAuthoritySha256 === sha256(canonicalJson(rate)) :
    exact(value, ['consolidationSha256']) && hash(value.consolidationSha256)
export const validJoin = (value, stream, manifest, result, rate) => {
  if (!exact(value, ['schemaVersion', 'stream', 'record', 'receipt']) || value.schemaVersion !== schema('stream-join', manifest.authority) || value.stream !== stream || !exact(value.record, streamKeys)) return false
  const record = value.record
  if (record.schemaVersion !== schema('stream-record', manifest.authority) || record.stream !== stream || record.manifestHash !== manifestHash(manifest) || !exactRequested(record, manifest) || !actual(actualFrom(record)) || !sameActual(record, result) || record.resultHash !== result.resultHash || !validIdentity(record.recordIdentity) || !validStreamPayload(stream, record.payload, result, rate)) return false
  if (canonicalJson(record.cost) !== canonicalJson(stream === 'cost' ? unavailable(rate) : null)) return false
  return exact(value.receipt, ['schemaVersion', 'stream', 'writeId', 'recordHash']) && value.receipt.schemaVersion === schema('stream-receipt', manifest.authority) && value.receipt.stream === stream && value.receipt.writeId === `${manifest.attemptId}:${stream}` && value.receipt.recordHash === sha256(canonicalJson(record))
}
export const validStreamCommitment = (dispatch, joins) => validStreamHashes(dispatch?.externalDispatchAuthority?.payload?.streamRecordHashes)
  && canonicalJson(dispatch.externalDispatchAuthority.payload.streamRecordHashes) === canonicalJson(streamHashes(joins))

export const createResume = (manifest, dispatch, result, joins) => ({ schemaVersion: schema('resume-receipt', manifest.authority), manifestHash: manifestHash(manifest), dispatchReceiptHash: sha256(canonicalJson(dispatch)), resultHash: sha256(canonicalJson(result)), attemptId: manifest.attemptId, streamRecordHashes: Object.fromEntries(Object.entries(joins).map(([stream, join]) => [stream, join.receipt.recordHash])) })
export const validResume = (value, manifest, dispatch, result, joins) => exact(value, ['schemaVersion', 'manifestHash', 'dispatchReceiptHash', 'resultHash', 'attemptId', 'streamRecordHashes']) && value.schemaVersion === schema('resume-receipt', manifest.authority) && value.manifestHash === manifestHash(manifest) && value.dispatchReceiptHash === sha256(canonicalJson(dispatch)) && value.resultHash === sha256(canonicalJson(result)) && value.attemptId === manifest.attemptId && canonicalJson(value.streamRecordHashes) === canonicalJson(Object.fromEntries(Object.entries(joins).map(([stream, join]) => [stream, join.receipt.recordHash])))
const scanRules = Object.freeze([
  ['raw_body', /"(?:body|description|raw(?:_?(?:body|data|text))?)"\s*:/gi],
  ['secret', /(?:"(?:password|secret|api[_-]?key|authorization)"\s*:|password\s*=|bearer\s+|sk-[a-z0-9_-]{8,})/gi],
  ['customer_raw_data', /(?:"(?:customer(?:Name|Email|Phone)?|email|phone)"\s*:|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi],
])
const scanText = (file, value) => scanRules.flatMap(([rule, pattern]) => {
  const matches = [...canonicalJson(value).matchAll(pattern)].map(([match]) => match)
  return matches.length ? [{ file, rule, matchSha256: sha256(canonicalJson(matches)) }] : []
})
const scan = (documents) => {
  if (!exact(documents, SANITIZATION_SCANNED_FILES)) throw new Error('REAL_E2_SANITIZATION_DOCUMENT_SET_INVALID')
  const scannedFileHashes = Object.fromEntries(SANITIZATION_SCANNED_FILES.map((file) => [file, sha256(canonicalJson(documents[file]))]))
  return { scannedFileHashes, findings: SANITIZATION_SCANNED_FILES.flatMap((file) => scanText(file, documents[file])) }
}
const validFinding = (value) => exact(value, ['file', 'rule', 'matchSha256']) && SANITIZATION_SCANNED_FILES.includes(value.file) && scanRules.some(([rule]) => rule === value.rule) && hash(value.matchSha256)
export const createSanitization = (manifest, documents) => {
  const evidence = scan(documents)
  return { schemaVersion: schema('sanitization-result', manifest.authority), scannerVersion: 'customer-defect-triage/real-e2-sanitization-scan/v1', manifestHash: manifestHash(manifest), attemptId: manifest.attemptId, ...evidence, residualFindingCount: evidence.findings.length }
}
export const validSanitization = (value, manifest, documents) => {
  if (!exact(value, ['schemaVersion', 'scannerVersion', 'manifestHash', 'attemptId', 'scannedFileHashes', 'findings', 'residualFindingCount']) || value.schemaVersion !== schema('sanitization-result', manifest.authority) || value.scannerVersion !== 'customer-defect-triage/real-e2-sanitization-scan/v1' || value.manifestHash !== manifestHash(manifest) || value.attemptId !== manifest.attemptId || !Array.isArray(value.findings) || !value.findings.every(validFinding) || value.residualFindingCount !== value.findings.length || value.residualFindingCount !== 0) return false
  const evidence = scan(documents)
  return canonicalJson(value.scannedFileHashes) === canonicalJson(evidence.scannedFileHashes) && canonicalJson(value.findings) === canonicalJson(evidence.findings)
}
