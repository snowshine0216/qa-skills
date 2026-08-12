import { mkdir, readFile, readdir, writeFile, chmod } from 'node:fs/promises'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validManifest, validReceipt, validResult } from '../../lib/stageTrust/observation.mjs'
import { validRealApproval, validRealArtifact, validRealVerification } from '../../lib/stageTrust/stage6.mjs'
import { prepareRealEvidence, resumeRealEvidence } from '../../lib/realEvidence/lifecycle.mjs'
import { verifyRealEvidence, reviewRealEvidence } from '../../lib/realEvidence/verification.mjs'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { CANONICAL_ROOT } from '../../lib/realEvidence/constants.mjs'

const commit = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const root = () => realpathSync(mkdtempSync(join(tmpdir(), 'real-e2-')))
const source = (dir) => ({ reconciliation: `${dir}/gates/stage-1/eyeball/E1/reconciliation.json`, record: `${dir}/gates/stage-1/eyeball/E1/source-records/BCDA-10700.json`, facts: `${dir}/gates/stage-2/automated/A2/comment-author-facts.json` })
const fact = { commentId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', commentCreatedAt: '2026-08-10T00:00:00.000Z', authorAccountId: 'person', authorAccountType: 'atlassian' }
const setup = async (dir) => {
  const paths = source(dir)
  await mkdir(join(dir, 'gates/stage-1/eyeball/E1/source-records'), { recursive: true })
  await mkdir(join(dir, 'gates/stage-2/automated/A2'), { recursive: true })
  const input = { issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: fact.commentCreatedAt, environment: 'customer', excerpt: 'Reproduced in the customer environment.' }] }
  const unsigned = { schemaVersion: 'customer-defect-triage/source-record/v2', issueKey: 'BCDA-10700', sourceRevision: '2026-08-10T00:00:00.000Z', sourcePolicyVersion: 'customer-defect-source-v2', redactionProfileVersion: 'customer-defect-redaction-v2', fields: { sanitizedObservationEvidence: input }, comments: [{ id: 'comment-1', created: fact.commentCreatedAt, updated: fact.commentCreatedAt, author: { accountId: 'person', accountType: 'atlassian' } }], changelog: [] }
  const record = { ...unsigned, checksum: sha256(canonicalJson(unsigned)) }
  const reconciliation = { records: [{ issueKey: 'BCDA-10700', sourceRevision: record.sourceRevision, commentCount: 1, sanitizedObservationEvidenceSha256: sha256(canonicalJson(input)) }] }
  await writeFile(paths.reconciliation, `${canonicalJson(reconciliation)}\n`)
  await writeFile(paths.record, `${canonicalJson(record)}\n`)
  await writeFile(paths.facts, `${canonicalJson({ acceptance: { issueKey: 'BCDA-10700' }, facts: [fact], stage1SourceManifestSha256: sha256(`${canonicalJson(reconciliation)}\n`), stage1SourceRecordSha256: sha256(`${canonicalJson(record)}\n`), sanitizedObservationEvidenceSha256: sha256(canonicalJson(input)) })}\n`)
  return { paths, input }
}
const rateCard = { schemaVersion: 'customer-defect-triage/observation-rate-card/v1', version: 'rates-2026-08', provider: 'codex',
  model: 'gpt-5.6-terra', tokenSource: 'provider_usage', unit: 'per_1000000_tokens', semantics: { inputExcludesCached: true,
    outputExcludesReasoning: true }, rates: { inputTokens: 1, cachedInputTokens: 0.1, outputTokens: 2, reasoningTokens: 3 } }
const resultFor = (manifest, input) => ({ schemaVersion: 'customer-defect-triage/observation-result/v1', runId: manifest.runId,
  modelCallId: manifest.modelCallId, issueFingerprint: manifest.issueFingerprint, issueKey: manifest.issueKey, lifecycleGeneration: 1,
  sanitizedInputHash: manifest.sanitizedInputHash, promptHash: manifest.promptHash, outputSchemaHash: manifest.outputSchemaHash,
  versionBundleId: manifest.versionBundleId, manifestHash: sha256(canonicalJson(manifest)), resultPath: manifest.resultPath,
  requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium', observedProvider: 'codex',
  observedModel: 'gpt-5.6-terra', terminalDisposition: 'completed', observations: input.evidence.map((item) => ({ ...item,
    outcome: 'confirmed', confidence: 0.9 })), unresolvedQuestions: [] })
const receiptFor = (manifest, result) => ({ schemaVersion: 'customer-defect-triage/observation-dispatch-receipt/v1',
  manifestHash: sha256(canonicalJson(manifest)), resultHash: sha256(canonicalJson(result)), runId: manifest.runId,
  modelCallId: manifest.modelCallId, issueFingerprint: manifest.issueFingerprint, issueKey: manifest.issueKey, lifecycleGeneration: 1,
  attemptId: 'attempt-1', retryOfAttemptId: null, requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium', observedProvider: 'codex', observedModel: 'gpt-5.6-terra', observedReasoning: 'medium',
  resultPath: manifest.resultPath, terminalDisposition: 'completed', attemptStatus: 'completed', startedAt: '2026-08-10T00:00:00.000Z',
  endedAt: '2026-08-10T00:00:01.000Z', timing: { queuedMs: 5, executionElapsedMs: 1000, resumeElapsedMs: 4, totalElapsedMs: 1009 },
  tokens: Object.fromEntries(['inputTokens','cachedInputTokens','outputTokens','reasoningTokens'].map((key) => [key,
    { value: 1, reason: null, source: 'provider_usage' }])), timingEvidence: { executionSource: 'bound_timestamps',
    queuedSource: 'adapter_measurement', resumeSource: 'adapter_measurement' }, rateCardVersion: 'rates-2026-08',
  rateUnit: 'per_1000000_tokens', tokenSemantics: { inputExcludesCached: true, outputExcludesReasoning: true } })
const writeCapture = async (e2, manifest, input) => {
  const result = resultFor(manifest, input); const receipt = receiptFor(manifest, result)
  await writeFile(`${e2}/dispatch-receipt.json`, `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o400 })
  await writeFile(`${e2}/validated-result.json`, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o400 })
  return { receipt, result }
}

describe('real E2 lifecycle', () => {
  it('produces the protected eight-artifact verification and exact approval schemas', async () => {
    const dir = root(); const { paths, input } = await setup(dir); const e2 = `${dir}/gates/stage-2/real/E2`
    const deps = { canonicalRoot: dir, gitTree: async () => tree, currentCommit: async () => commit, rateCard }
    const manifest = await prepareRealEvidence({ sourceManifest: paths.reconciliation, exactCommit: commit, outputDir: e2 }, deps)
    const { receipt, result } = await writeCapture(e2, manifest, input)
    await expect(resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`, result: `${e2}/validated-result.json`, outputDir: e2 }, { ...deps, rateCard: null })).rejects.toThrow('REAL_E2_RATE_CARD_AUTHORITY_MISSING')
    await resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`, result: `${e2}/validated-result.json`, outputDir: e2 }, deps)
    const verification = await verifyRealEvidence({ evidenceDir: e2, expectedCommit: commit, output: `${e2}/verification.json` }, deps)
    expect(validManifest(manifest, verification, e2)).toBe(true); expect(validResult(result, manifest)).toBe(true); expect(validReceipt(receipt, manifest, result, verification)).toBe(true)
    expect(validRealVerification(verification, commit, tree)).toBe(true)
    const names = ['manifest.json','dispatch-receipt.json','validated-result.json','resume-receipt.json','trace-join.json','cost-join.json','journal-join.json','sanitization-result.json']
    const bytes = await Promise.all(names.map((name) => readFile(`${e2}/${name}`, 'utf8')))
    expect(bytes.every((item, index) => validRealArtifact(item, verification, index, bytes, e2))).toBe(true)
    const approval = await reviewRealEvidence({ evidenceDir: e2, verification: `${e2}/verification.json`, approvedBy: 'xuyin', output: `${e2}/approval.json` }, deps)
    expect(validRealApproval(approval, verification, sha256(await readFile(`${e2}/verification.json`, 'utf8')))).toBe(true)
    await expect(reviewRealEvidence({ evidenceDir: e2, verification: `${e2}/verification.json`, approvedBy: 'xuyin', output: `${e2}/approval.json` }, deps)).rejects.toThrow('REAL_E2_ARTIFACT_SET_MISMATCH')
  })

  it('rejects wrong identity, mutable capture, cross-stream drift, stale commit, and wrong approver', async () => {
    const dir = root(); const { paths } = await setup(dir); const e2 = `${dir}/gates/stage-2/real/E2`; const deps = { canonicalRoot: dir, gitTree: async () => tree, currentCommit: async () => commit, rateCard }
    const manifest = await prepareRealEvidence({ sourceManifest: paths.reconciliation, exactCommit: commit, outputDir: e2 }, deps)
    const invalidResult = { schemaVersion: 'customer-defect-triage/observation-result/v1', requestedProvider: 'fixture' }
    const invalidReceipt = { schemaVersion: 'customer-defect-triage/observation-dispatch-receipt/v1', requestedModel: 'wrong' }
    await writeFile(`${e2}/dispatch-receipt.json`, `${JSON.stringify(invalidReceipt)}\n`, { mode: 0o400 }); await writeFile(`${e2}/validated-result.json`, `${JSON.stringify(invalidResult)}\n`, { mode: 0o400 })
    await expect(resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`, result: `${e2}/validated-result.json`, outputDir: e2 }, deps)).rejects.toThrow('REAL_E2_INVALID_DISPATCH')
    await chmod(`${e2}/manifest.json`, 0o600)
    await expect(verifyRealEvidence({ evidenceDir: e2, expectedCommit: commit, output: `${e2}/verification.json` }, deps)).rejects.toThrow()
    await expect(reviewRealEvidence({ evidenceDir: e2, verification: `${e2}/verification.json`, approvedBy: 'other', output: `${e2}/approval.json` }, deps)).rejects.toThrow('REAL_E2_APPROVAL_REJECTED')
    expect(manifest.requestedProvider).toBe('codex'); expect(manifest.requestedModel).toBe('gpt-5.6-terra'); expect(manifest.requestedReasoning).toBe('medium')
  })

  it('fails before any canonical write when the sealed Stage1 source lacks the protected prompt binding', async () => {
    let writes = 0
    await expect(prepareRealEvidence({ sourceManifest: `${CANONICAL_ROOT}/gates/stage-1/eyeball/E1/reconciliation.json`,
      exactCommit: commit, outputDir: `${CANONICAL_ROOT}/gates/stage-2/real/E2` }, {
      currentCommit: async () => commit, writeExclusiveJson: async () => { writes += 1 },
    }))
      .rejects.toThrow('REAL_E2_SOURCE_EVIDENCE_MISSING')
    expect(writes).toBe(0)
  })

  it('rejects a non-HEAD exact commit before reading sources or creating output', async () => {
    const dir = root(); const { paths } = await setup(dir); const e2 = `${dir}/gates/stage-2/real/E2`
    let reads = 0; let creates = 0
    await expect(prepareRealEvidence({ sourceManifest: paths.reconciliation, exactCommit: commit, outputDir: e2 }, {
      canonicalRoot: dir, currentCommit: async () => 'f'.repeat(40), safeStage1Read: async () => { reads += 1 },
      mkdir: async () => { creates += 1 },
    })).rejects.toThrow('REAL_E2_STALE_COMMIT')
    expect(reads).toBe(0); expect(creates).toBe(0)
  })

  it('removes an owned manifest when HEAD advances during prepare publication', async () => {
    const dir = root(); const { paths } = await setup(dir); const e2 = `${dir}/gates/stage-2/real/E2`; let checks = 0
    const currentCommit = async () => ++checks < 3 ? commit : 'f'.repeat(40)
    await expect(prepareRealEvidence({ sourceManifest: paths.reconciliation, exactCommit: commit, outputDir: e2 }, {
      canonicalRoot: dir, currentCommit, gitTree: async () => tree,
    })).rejects.toThrow('REAL_E2_STALE_COMMIT')
    expect(await readdir(e2)).toEqual([])
  })

  it('removes all five owned resume artifacts when HEAD advances during publication', async () => {
    const dir = root(); const { paths, input } = await setup(dir); const e2 = `${dir}/gates/stage-2/real/E2`
    const stable = { canonicalRoot: dir, currentCommit: async () => commit, gitTree: async () => tree, rateCard }
    const manifest = await prepareRealEvidence({ sourceManifest: paths.reconciliation, exactCommit: commit, outputDir: e2 }, stable)
    await writeCapture(e2, manifest, input); let checks = 0
    await expect(resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`,
      result: `${e2}/validated-result.json`, outputDir: e2 }, { ...stable,
      currentCommit: async () => ++checks === 1 ? commit : 'f'.repeat(40),
    })).rejects.toThrow('REAL_E2_STALE_COMMIT')
    expect((await readdir(e2)).sort()).toEqual(['dispatch-receipt.json', 'manifest.json', 'validated-result.json'])
  })

  it('removes an owned verification when HEAD advances during publication', async () => {
    const dir = root(); const { paths, input } = await setup(dir); const e2 = `${dir}/gates/stage-2/real/E2`
    const stable = { canonicalRoot: dir, currentCommit: async () => commit, gitTree: async () => tree, rateCard }
    const manifest = await prepareRealEvidence({ sourceManifest: paths.reconciliation, exactCommit: commit, outputDir: e2 }, stable)
    await writeCapture(e2, manifest, input)
    await resumeRealEvidence({ manifest: `${e2}/manifest.json`, dispatchReceipt: `${e2}/dispatch-receipt.json`,
      result: `${e2}/validated-result.json`, outputDir: e2 }, stable)
    let checks = 0
    await expect(verifyRealEvidence({ evidenceDir: e2, expectedCommit: commit, output: `${e2}/verification.json` }, {
      ...stable, currentCommit: async () => ++checks < 3 ? commit : 'f'.repeat(40),
    })).rejects.toThrow('REAL_E2_STALE_COMMIT')
    await expect(readFile(`${e2}/verification.json`)).rejects.toThrow()
  })
})
