import { describe, expect, it } from 'vitest'
import { validManifest, validReceipt, validResult } from '../../lib/stageTrust/observation.mjs'
import { validRealApproval, validRealArtifact, validRealVerification } from '../../lib/stageTrust/stage6.mjs'
import { producerShapedE2, oid, tree, realDirectory, source } from '../stageTrust/profileFixtures.mjs'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const mutate = (bytes, patch) => canonicalJson({ ...JSON.parse(bytes), ...patch })

describe('protected real-E2 compatibility', () => {
  it('rejects identity, commit/tree/bundle/attempt, stream, timing/token, secret, and reused approval drift', async () => {
    const shaped = await producerShapedE2(oid, tree, realDirectory, source)
    const verification = JSON.parse(shaped.verification); const approval = JSON.parse(shaped.approval); const artifacts = shaped.artifacts
    const [manifest, receipt, result] = artifacts.map(JSON.parse)
    expect(validManifest(manifest, verification, realDirectory)).toBe(true); expect(validResult(result, manifest)).toBe(true); expect(validReceipt(receipt, manifest, result, verification)).toBe(true)
    expect(validRealVerification(verification, oid, tree)).toBe(true); expect(validRealApproval(approval, verification, sha256(shaped.verification))).toBe(true)
    for (const [index, patch] of [[0, { requestedProvider: 'fixture' }], [0, { requestedModel: 'wrong' }], [0, { requestedReasoning: 'low' }],
      [1, { attemptId: 'other' }], [3, { resultHash: 'f'.repeat(64) }], [4, { recordHash: 'f'.repeat(64) }], [7, { sourceKind: 'fixture' }],
      [7, { unexpectedSecret: 'password: raw' }]]) {
      const changed = [...artifacts]; changed[index] = mutate(changed[index], patch)
      expect(validRealArtifact(changed[index], verification, index, changed, realDirectory)).toBe(false)
    }
    expect(validRealVerification({ ...verification, candidateTree: 'f'.repeat(40) }, oid, tree)).toBe(false)
    expect(validRealVerification({ ...verification, versionBundleSha256: 'f'.repeat(64) }, oid, tree)).toBe(true)
    expect(validRealApproval({ ...approval, verificationSha256: 'f'.repeat(64) }, verification, sha256(shaped.verification))).toBe(false)
    expect(validRealApproval(approval, { ...verification, attemptId: 'other' }, sha256(shaped.verification))).toBe(false)
  })
})

describe('real E2 CLI routing', () => {
  it('reaches the non-protected implementation and rejects malformed commands as usage', () => {
    const root = resolve(import.meta.dirname, '../../../../../')
    const script = 'skills/customer-defect-triage/scripts/run.sh'
    const canonical = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 10_000 }).stdout.trim()
    const prepare = spawnSync('bash', [script, 'prepare-real-observation-capture', '--source-manifest', `${canonical}/gates/stage-1/eyeball/E1/reconciliation.json`,
      '--exact-commit', head, '--output-dir', `${canonical}/gates/stage-2/real/E2`], { cwd: root, encoding: 'utf8', timeout: 10_000 })
    expect(prepare.status).toBe(3); expect(prepare.stderr).toContain('REAL_E2_SOURCE_EVIDENCE_MISSING')
    const malformed = spawnSync('bash', [script, 'prepare-real-observation-capture', '--source-manifest'], { cwd: root, encoding: 'utf8', timeout: 10_000 })
    expect(malformed.status).toBe(1); expect(malformed.stderr).toContain('REAL_E2_USAGE')
  })
})
