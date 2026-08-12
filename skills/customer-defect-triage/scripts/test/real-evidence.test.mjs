import { describe, expect, it } from 'vitest'
import { REAL_E2_FILES, validateRealEvidencePaths, verifyRealEvidence } from '../lib/real-evidence.mjs'

const root = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2'
const commit = 'a'.repeat(40)
const manifest = { schemaVersion: 'customer-defect-triage/real-e2-manifest/v1', exactCommit: commit,
  sourceKind: 'real_outer_orchestrator', versionBundleId: 'b'.repeat(64), runId: 'run', modelCallId: 'call',
  issueFingerprint: 'c'.repeat(64), lifecycleGeneration: 1, requestedProvider: 'openai', requestedModel: 'gpt',
  requestedReasoning: 'high', sanitizedInputHash: 'd'.repeat(64), promptHash: 'e'.repeat(64), schemaHash: 'f'.repeat(64), limits: { maxPromptTokens: 1, maxResponseTokens: 1 } }
const artifact = (name) => name === 'manifest.json' ? manifest : { schemaVersion: 'test/v1', sourceKind: 'real_outer_orchestrator', exactCommit: commit, manifestHash: '0'.repeat(64) }

describe('real E2 evidence', () => {
  it('accepts only exact canonical E2 paths and rejects fixture/A5 paths', () => {
    expect(validateRealEvidencePaths({ outputDir: root })).toEqual(Object.fromEntries(REAL_E2_FILES.map((name) => [name, `${root}/${name}`])))
    expect(() => validateRealEvidencePaths({ outputDir: `${root}/other` })).toThrow('REAL_E2_CANONICAL_PATH_REQUIRED')
    expect(() => validateRealEvidencePaths({ outputDir: '/tmp/scripts/test/fixtures/E2' })).toThrow('REAL_E2_CANONICAL_PATH_REQUIRED')
  })

  it('fails closed for fixture evidence before any verification write', async () => {
    const writes = []
    await expect(verifyRealEvidence({ evidenceDir: root, expectedCommit: commit, output: `${root}/verification.json` }, {
      readFile: async () => '{}', lstat: async () => ({ isFile: () => true, isSymbolicLink: () => false, mode: 0o100400 }),
      writeExclusiveJson: async (...args) => writes.push(args), pathFor: (name) => `/tmp/automated/A5/${name}`,
    })).rejects.toThrow('REAL_E2_MANIFEST_MISMATCH')
    expect(writes).toEqual([])
  })
})
