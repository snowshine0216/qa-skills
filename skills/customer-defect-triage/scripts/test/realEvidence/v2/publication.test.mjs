import { describe, expect, it } from 'vitest'
import { createManifest, createResume, createSanitization, validAuthority, validJoin, validManifest, validResult, validSanitization } from '../../../lib/realEvidence/v2/publication.mjs'
import { approvalDocument, resumeDocuments, validFinalV2Package, verificationDocument } from '../../../lib/realEvidence/v2/staged.mjs'
import { dispatch, durable, manifest, rate, result } from './fixture.mjs'
import { canonicalJson } from '../../../lib/canonical-json.mjs'
import { sha256 } from '../../../lib/sha256.mjs'
import { V2_PROMPT_CONTRACT, V2_REQUEST_LIMITS, V2_RESULT_CONTRACT, createV2VersionBundle, validV2Prompt } from '../../../lib/realEvidence/v2/bundle.mjs'

const oid = (value) => value.repeat(40)
const hash = (value) => value.repeat(64)
const authority = Object.freeze({
  amendment: { version: 'stage-2-trust-amendment/v1', seal: { path: 'gates/stage-2/trust-amendment/seal.json', sha256: hash('a') }, successorCommit: oid('b'), successorTree: oid('c') },
  candidateCommit: oid('d'), candidateTree: oid('e'),
  a2PromptArtifact: { path: 'gates/stage-2/attempts/v2/automated/A2/sanitized-observation-evidence.json', sha256: hash('f') },
  versionBundle: { id: hash('1'), sha256: hash('2') },
  rateAuthority: { path: 'skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json', blob: oid('3'), sha256: hash('4') },
})

describe('v2 staged publication', () => {
  it('publishes one body-free A2/result contract and the actual v2 limits', () => {
    const bundle = createV2VersionBundle({ codeRevision: oid('a') })
    expect(bundle).toMatchObject({ promptContract: V2_PROMPT_CONTRACT, resultContract: V2_RESULT_CONTRACT, limits: V2_REQUEST_LIMITS })
    expect(bundle.id).toBe(bundle.sha256)
    expect(validV2Prompt({ issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer' }] })).toBe(true)
  })

  it('commits static authority in the manifest without inventing execution facts', () => {
    const manifest = createManifest({ authority, promptHash: hash('5'), requestHash: hash('6'), issueKey: 'BCDA-10700', acceptedEvidenceIds: ['comment-1'] })
    expect(validAuthority(authority)).toBe(true)
    expect(validManifest(manifest)).toBe(true)
    expect(manifest).not.toHaveProperty('modelCallId')
    expect(manifest).not.toHaveProperty('timestamps')
    expect(Object.keys(manifest.declaredOutputs)).toHaveLength(10)
  })

  it('emits internally consistent v7 schemas from a v7 amendment authority', () => {
    const v7 = { ...authority, amendment: { ...authority.amendment, version: 'stage-2-trust-amendment/v7', seal: {
      path: 'gates/stage-2/trust-amendments/v7/seal.json', sha256: hash('a') } },
      a2PromptArtifact: { path: 'gates/stage-2/attempts/v7/automated/A2/sanitized-observation-evidence.json', sha256: hash('f') } }
    const prepared = createManifest({ authority: v7, promptHash: hash('5'), requestHash: hash('6'), issueKey: 'BCDA-10700', acceptedEvidenceIds: ['comment-1'] })
    expect(validAuthority(v7)).toBe(true)
    expect(prepared.schemaVersion).toBe('customer-defect-triage/real-e2-manifest/v7')
    expect(prepared.declaredOutputs.manifest).toContain('/attempts/v7/real/E2/')
  })

  it('rejects a descriptor that binds E2 to a non-sealed amendment identity', () => {
    expect(validAuthority({ ...authority, amendment: { ...authority.amendment, seal: { ...authority.amendment.seal, sha256: 'nope' } } })).toBe(false)
  })

  it('rejects drift in every actual execution field across result and durable streams', () => {
    const prepared = manifest(), receipt = dispatch(prepared), response = result(prepared, receipt)
    const mutations = {
      modelCallId: 'other-call',
      timestamps: { ...response.timestamps, endedAt: '2026-08-12T00:00:02.000Z' },
      timing: { ...response.timing, executionElapsedMs: 999, totalElapsedMs: 999 },
      tokens: { ...response.tokens, outputTokens: { value: 1, reason: null, source: 'provider_usage' } },
    }
    for (const [key, changed] of Object.entries(mutations)) expect(validResult({ ...response, [key]: changed }, prepared, receipt)).toBe(false)
    const streams = durable(prepared, response)
    for (const stream of ['trace', 'cost', 'journal']) for (const [key, changed] of Object.entries(mutations)) {
      const join = { schemaVersion: 'customer-defect-triage/real-e2-stream-join/v2', stream,
        record: { ...streams[stream].record, [key]: changed }, receipt: streams[stream].receipt }
      expect(validJoin(join, stream, prepared, response, rate.value)).toBe(false)
    }
  })
})

describe('v2 staged publication', () => {
  it('permits only body-free identifiers in result references', () => {
    const prepared = manifest(), receipt = dispatch(prepared), response = result(prepared, receipt)
    const changed = (values) => ({ ...response, ...values, resultHash: sha256(canonicalJson({ terminalDisposition: values.terminalDisposition ?? response.terminalDisposition,
      observations: values.observations ?? response.observations, unresolvedQuestions: values.unresolvedQuestions ?? response.unresolvedQuestions })) })
    expect(validResult(changed({ unresolvedQuestions: ['Customer email is person@example.com'] }), prepared, receipt)).toBe(false)
    expect(validResult(changed({ observations: [{ ...response.observations[0], evidenceId: 'raw customer complaint' }] }), prepared, receipt)).toBe(false)
    expect(validResult(changed({ observations: [{ ...response.observations[0], evidenceId: 'unaccepted-id' }] }), prepared, receipt)).toBe(false)
    expect(validResult(changed({ observations: [] }), prepared, receipt)).toBe(false)
    expect(validResult(changed({ terminalDisposition: 'incomplete' }), prepared, receipt)).toBe(false)
  })

  it('records deterministic scan evidence for every pre-verification document and rejects residual raw data', () => {
    const prepared = manifest(), receipt = dispatch(prepared), response = result(prepared, receipt), streams = durable(prepared, response)
    const documents = {
      'manifest.json': prepared, 'dispatch-receipt.json': receipt, 'validated-result.json': response,
      'resume-receipt.json': { safe: true }, 'trace-join.json': streams.trace, 'cost-join.json': streams.cost, 'journal-join.json': streams.journal,
    }
    const sanitized = createSanitization(prepared, documents)
    expect(sanitized).toMatchObject({ scannerVersion: 'customer-defect-triage/real-e2-sanitization-scan/v1', residualFindingCount: 0, findings: [] })
    expect(Object.keys(sanitized.scannedFileHashes)).toEqual(Object.keys(documents))
    expect(validSanitization(sanitized, prepared, documents)).toBe(true)
    const leaked = { ...documents, 'validated-result.json': { ...response, body: 'customer@example.com password=not-safe' } }
    const rejected = createSanitization(prepared, leaked)
    expect(rejected.residualFindingCount).toBeGreaterThan(0)
    expect(rejected.findings.map(({ rule }) => rule)).toEqual(expect.arrayContaining(['raw_body', 'secret', 'customer_raw_data']))
    expect(validSanitization(rejected, prepared, leaked)).toBe(false)
  })

  it('rejects coherently rehashed stream replacements that retain a genuine outer signature', () => {
    const prepared = manifest(), receipt = dispatch(prepared), response = result(prepared, receipt), streams = durable(prepared, response)
    const files = { 'manifest.json': prepared, 'dispatch-receipt.json': receipt, 'validated-result.json': response,
      ...resumeDocuments({ manifest: prepared, dispatch: receipt, result: response, durable: streams, rate }) }
    files['verification.json'] = verificationDocument({ files, rate }); files['approval.json'] = approvalDocument(files['verification.json'], 'xuyin')
    for (const stream of ['trace', 'cost', 'journal']) {
      const joined = files[`${stream}-join.json`]; joined.record.recordIdentity.recordSha256 = hash(stream[0]);
      joined.receipt.recordHash = sha256(canonicalJson(joined.record))
    }
    const joins = Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, files[`${stream}-join.json`]]))
    files['resume-receipt.json'] = createResume(prepared, receipt, response, joins)
    const scanned = ['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json']
    files['sanitization-result.json'] = createSanitization(prepared, Object.fromEntries(scanned.map((name) => [name, files[name]])))
    const names = [...scanned, 'sanitization-result.json'], hashes = Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, joins[stream].receipt.recordHash]))
    files['verification.json'] = { ...files['verification.json'], streamRecordHashes: hashes, fileHashes: Object.fromEntries(names.map((name) => [name, sha256(canonicalJson(files[name]))])) }
    files['approval.json'] = { ...files['approval.json'], verificationSha256: sha256(canonicalJson(files['verification.json'])) }
    expect(validFinalV2Package({ files, rate })).toBe(false)
  })
})
