import { canonicalJson } from '../../../lib/canonical-json.mjs'
import { sha256 } from '../../../lib/sha256.mjs'
import { unavailableRateAuthority } from '../../../lib/realEvidence/v2/rateAuthority.mjs'
import { manifestHash } from '../../../lib/realEvidence/v2/publication.mjs'
import { prepareDocument } from '../../../lib/realEvidence/v2/staged.mjs'

const oid = (value) => value.repeat(40)
const hash = (value) => value.repeat(64)
export const rate = { value: unavailableRateAuthority(), blob: oid('a') }
export const authority = { amendment: { version: 'stage-2-trust-amendment/v1', seal: { path: 'gates/stage-2/trust-amendment/seal.json', sha256: hash('b') }, successorCommit: oid('c'), successorTree: oid('d') }, candidateCommit: oid('e'), candidateTree: oid('f'), a2PromptArtifact: { path: 'gates/stage-2/attempts/v2/automated/A2/sanitized-observation-evidence.json', sha256: hash('1') }, versionBundle: { id: hash('2'), sha256: hash('3') }, rateAuthority: { path: 'skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json', blob: oid('a'), sha256: sha256(canonicalJson(rate.value)) } }
const promptInput = { issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer' }] }
const promptHash = sha256(canonicalJson(promptInput))
export const source = { artifactBytes: canonicalJson({ candidateCommit: oid('e'), candidateTree: oid('f'), acceptedEvidenceIds: ['comment-1'],
  promptInput, promptHash }), candidateCommit: oid('e'), candidateTree: oid('f'), promptHash, input: promptInput, record: { issueKey: 'BCDA-10700' } }
authority.a2PromptArtifact.sha256 = sha256(source.artifactBytes)
const actual = { modelCallId: 'outer-call-1', timestamps: { startedAt: '2026-08-12T00:00:00.000Z', endedAt: '2026-08-12T00:00:01.000Z' }, timing: { queuedMs: 0, executionElapsedMs: 1000, resumeElapsedMs: 0, totalElapsedMs: 1000 }, tokens: Object.fromEntries(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'].map((key) => [key, { value: 0, reason: null, source: 'provider_usage' }])) }
export const manifest = () => prepareDocument({ descriptor: { schemaVersion: 'customer-defect-triage/stage-2-amendment-authority/v2', authority }, source, rate })
const output = { terminalDisposition: 'completed', observations: [{ evidenceId: 'comment-1', outcome: 'confirmed', confidence: 0.9 }], unresolvedQuestions: [] }
const resultHash = sha256(canonicalJson(output))
const version = (value) => ['v7', 'v6', 'v5', 'v4', 'v3'].includes(value.authority.amendment.version.slice(-2)) ? value.authority.amendment.version.slice(-2) : 'v2'
export const dispatch = (value, committedStreams = streamRecordHashes(value)) => ({ schemaVersion: `customer-defect-triage/real-e2-dispatch-receipt/${version(value)}`, manifestHash: manifestHash(value), ...Object.fromEntries(Object.keys(value).filter((key) => !['schemaVersion', 'authority', 'declaredOutputs'].includes(key)).map((key) => [key, value[key]])), ...actual,
  externalDispatchAuthority: { schemaVersion: 'customer-defect-triage/outer-dispatch-attestation/v1', algorithm: 'sshsig-ed25519', keyId: 'fixture-key',
    payload: { candidateCommit: value.authority.candidateCommit, candidateTree: value.authority.candidateTree, attemptId: value.attemptId,
      requestSha256: value.requestHash, manifestHash: manifestHash(value), ...actual, resultHash, streamRecordHashes: committedStreams }, signature: Buffer.from('fixture-signature').toString('base64') } })
export const result = (value, receipt) => {
  const core = Object.fromEntries([...Object.keys(value).filter((key) => !['schemaVersion', 'authority', 'declaredOutputs'].includes(key)), ...Object.keys(actual)].map((key) => [key, actual[key] ?? value[key]]))
  return { schemaVersion: `customer-defect-triage/real-e2-validated-result/${version(value)}`, manifestHash: manifestHash(value), dispatchReceiptHash: sha256(canonicalJson(receipt)), ...core, ...output, resultHash }
}
export const durable = (value, response) => Object.fromEntries(['trace', 'cost', 'journal'].map((stream, index) => {
  const payload = stream === 'trace' ? { outputSha256: response.resultHash } : stream === 'cost' ? { tokenMeasurements: response.tokens, rateAuthoritySha256: sha256(canonicalJson(rate.value)) } : { consolidationSha256: hash('9') }
  const record = { schemaVersion: `customer-defect-triage/real-e2-stream-record/${version(value)}`, stream, manifestHash: manifestHash(value), ...Object.fromEntries(Object.keys(value).filter((key) => !['schemaVersion', 'authority', 'declaredOutputs'].includes(key)).map((key) => [key, value[key]])), ...actual, resultHash: response.resultHash, recordIdentity: { path: `durable/${stream}/attempt.json`, writer: 'authenticated_outer_orchestrator', recordSha256: hash(String(index + 5)) }, payload, cost: stream === 'cost' ? { pricingStatus: 'unavailable', estimatedCostUsd: null, billedCostUsd: null, reason: 'PROVIDER_PRICING_UNAVAILABLE' } : null }
  return [stream, { record, receipt: { schemaVersion: `customer-defect-triage/real-e2-stream-receipt/${version(value)}`, stream, writeId: `${value.attemptId}:${stream}`, recordHash: sha256(canonicalJson(record)) } }]
}))
const streamRecordHashes = (value) => Object.fromEntries(Object.entries(durable(value, { resultHash, tokens: actual.tokens }))
  .map(([stream, join]) => [stream, join.receipt.recordHash]))
