import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { unavailableRateAuthority } from '../../lib/realEvidence/v2/rateAuthority.mjs'
import { manifestHash } from '../../lib/realEvidence/v2/publication.mjs'
import { approvalDocument, prepareDocument, resumeDocuments, validFinalV2Package, verificationDocument } from '../../lib/realEvidence/v2/staged.mjs'

const oid = (char) => char.repeat(40)
const digest = (char) => char.repeat(64)
const rate = { value: unavailableRateAuthority(), blob: oid('a') }
const authority = { amendment: { version: 'stage-2-trust-amendment/v1', seal: { path: 'gates/stage-2/trust-amendment/seal.json', sha256: digest('b') }, successorCommit: oid('c'), successorTree: oid('d') }, candidateCommit: oid('e'), candidateTree: oid('f'), a2PromptArtifact: { path: 'gates/stage-2/attempts/v2/automated/A2/sanitized-observation-evidence.json', sha256: digest('1') }, versionBundle: { id: digest('2'), sha256: digest('3') }, rateAuthority: { path: 'skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json', blob: oid('a'), sha256: sha256(canonicalJson(rate.value)) } }
const descriptor = { schemaVersion: 'customer-defect-triage/stage-2-amendment-authority/v2', authority }
const promptInput = { issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer' }] }
const promptHash = sha256(canonicalJson(promptInput))
const source = { artifactBytes: canonicalJson({ candidateCommit: oid('e'), candidateTree: oid('f'), acceptedEvidenceIds: ['comment-1'],
  promptInput, promptHash }), candidateCommit: oid('e'), candidateTree: oid('f'), promptHash, input: promptInput, record: { issueKey: 'BCDA-10700' } }
const actual = { modelCallId: 'outer-call-1', provider: 'codex', model: 'gpt-5.6-terra', timestamps: { startedAt: '2026-08-12T00:00:00.000Z', endedAt: '2026-08-12T00:00:01.000Z' }, timing: { queuedMs: 0, executionElapsedMs: 1000, resumeElapsedMs: 0, totalElapsedMs: 1000 }, tokens: Object.fromEntries(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'].map((key) => [key, { value: 0, reason: null, source: 'provider_usage' }])) }
authority.a2PromptArtifact.sha256 = sha256(source.artifactBytes)
const output = { terminalDisposition: 'completed', observations: [{ evidenceId: 'comment-1', outcome: 'confirmed', confidence: 0.9 }], unresolvedQuestions: [] }
const resultHash = sha256(canonicalJson(output))

const streamRecordHashes = (manifest) => Object.fromEntries(Object.entries(durable(manifest, { resultHash, tokens: actual.tokens }))
  .map(([stream, join]) => [stream, join.receipt.recordHash]))
const dispatched = (manifest) => ({ schemaVersion: 'customer-defect-triage/real-e2-dispatch-receipt/v2', manifestHash: manifestHash(manifest), ...Object.fromEntries(Object.keys(manifest).filter((key) => !['schemaVersion', 'authority', 'declaredOutputs'].includes(key)).map((key) => [key, manifest[key]])), ...actual,
  externalDispatchAuthority: { schemaVersion: 'customer-defect-triage/outer-dispatch-attestation/v1', algorithm: 'sshsig-ed25519', keyId: 'fixture-key',
    payload: { candidateCommit: manifest.authority.candidateCommit, candidateTree: manifest.authority.candidateTree,
      attemptId: manifest.attemptId, requestSha256: manifest.requestHash, manifestHash: manifestHash(manifest), modelCallId: actual.modelCallId,
      timestamps: actual.timestamps, timing: actual.timing, tokens: actual.tokens, resultHash,
      streamRecordHashes: streamRecordHashes(manifest) }, signature: Buffer.from('fixture-signature').toString('base64') } })
const result = (manifest, dispatch) => {
  const payload = Object.fromEntries([...Object.keys(manifest).filter((key) => !['schemaVersion', 'authority', 'declaredOutputs'].includes(key)), ...Object.keys(actual)].map((key) => [key, (actual[key] ?? manifest[key])]))
  return { schemaVersion: 'customer-defect-triage/real-e2-validated-result/v2', manifestHash: manifestHash(manifest), dispatchReceiptHash: sha256(canonicalJson(dispatch)), ...payload, ...output, resultHash }
}
const durable = (manifest, response) => Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => {
  const payload = stream === 'trace' ? { outputSha256: response.resultHash } : stream === 'cost' ? { tokenMeasurements: response.tokens, rateAuthoritySha256: sha256(canonicalJson(rate.value)) } : { consolidationSha256: digest('9') }
  const record = { schemaVersion: 'customer-defect-triage/real-e2-stream-record/v2', stream, manifestHash: manifestHash(manifest), ...Object.fromEntries(Object.keys(manifest).filter((key) => !['schemaVersion', 'authority', 'declaredOutputs'].includes(key)).map((key) => [key, manifest[key]])), ...actual, resultHash: response.resultHash, recordIdentity: { path: `durable/${stream}/attempt-1.json`, writer: 'authenticated_outer_orchestrator', recordSha256: digest(stream === 'trace' ? 'a' : stream === 'cost' ? 'b' : 'c') }, payload, cost: stream === 'cost' ? { pricingStatus: 'unavailable', estimatedCostUsd: null, billedCostUsd: null, reason: 'PROVIDER_PRICING_UNAVAILABLE' } : null }
  return [stream, { record, receipt: { schemaVersion: 'customer-defect-triage/real-e2-stream-receipt/v2', stream, writeId: `${manifest.attemptId}:${stream}`, recordHash: sha256(canonicalJson(record)) } }]
}))

describe('real E2 staged lifecycle', () => {
  it('keeps prepare static and requires authenticated actual execution at resume', () => {
    const manifest = prepareDocument({ descriptor, source, rate })
    expect(manifest.modelCallId).toBeUndefined()
    const dispatch = dispatched(manifest), response = result(manifest, dispatch)
    const resumed = resumeDocuments({ manifest, dispatch, result: response, durable: durable(manifest, response), rate })
    const files = { 'manifest.json': manifest, 'dispatch-receipt.json': dispatch, 'validated-result.json': response, ...resumed }
    const verification = verificationDocument({ files, rate })
    const approval = approvalDocument(verification, 'xuyin')
    expect(validFinalV2Package({ files: { ...files, 'verification.json': verification, 'approval.json': approval }, rate })).toBe(true)
    expect(validFinalV2Package({ files: { ...files, 'verification.json': verification, 'approval.json': { ...approval, approvedBy: 'other' } }, rate })).toBe(false)
  })

  it('rejects missing durable records and a coordinated stream replacement', () => {
    const manifest = prepareDocument({ descriptor, source, rate }), dispatch = dispatched(manifest), response = result(manifest, dispatch)
    expect(() => resumeDocuments({ manifest, dispatch, result: response, durable: {}, rate })).toThrow('REAL_E2_INVALID_DURABLE_STREAM')
    const streams = durable(manifest, response); streams.trace.record.attemptId = 'replacement'
    expect(() => resumeDocuments({ manifest, dispatch, result: response, durable: streams, rate })).toThrow('REAL_E2_INVALID_DURABLE_STREAM')
  })
})
