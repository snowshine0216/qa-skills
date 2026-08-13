import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { validAuthority, validDispatch, validJoin, validManifest, validResult } from '../../lib/realEvidence/v2/publication.mjs'
import { approvalDocument, resumeDocuments, validFinalV2Package, verificationDocument } from '../../lib/realEvidence/v2/staged.mjs'
import { authority, dispatch, durable, manifest, rate, result } from './v2/fixture.mjs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

describe('protected real-E2 compatibility', () => {
  it('rejects authority, dispatch, result, stream, rate, and approval drift', () => {
    const request = manifest(), receipt = dispatch(request), response = result(request, receipt)
    const streams = durable(request, response)
    const resumed = resumeDocuments({ manifest: request, dispatch: receipt, result: response, durable: streams, rate })
    const files = { 'manifest.json': request, 'dispatch-receipt.json': receipt, 'validated-result.json': response, ...resumed }
    const verification = verificationDocument({ files, rate })
    const complete = { ...files, 'verification.json': verification, 'approval.json': approvalDocument(verification, 'xuyin') }
    expect(validAuthority(authority)).toBe(true)
    expect(validManifest(request)).toBe(true)
    expect(validDispatch(receipt, request)).toBe(true)
    expect(validResult(response, request, receipt)).toBe(true)
    expect(validJoin(resumed['trace-join.json'], 'trace', request, response, rate.value)).toBe(true)
    expect(validFinalV2Package({ files: complete, rate })).toBe(true)
    const mutations = [
      (value) => { value['manifest.json'].authority.candidateTree = '0'.repeat(40) },
      (value) => { value['dispatch-receipt.json'].attemptId = 'other' },
      (value) => { value['validated-result.json'].resultHash = 'f'.repeat(64) },
      (value) => { value['trace-join.json'].record.payload.outputSha256 = 'f'.repeat(64) },
      (value) => { value['cost-join.json'].record.payload.rateAuthoritySha256 = 'f'.repeat(64) },
      (value) => { value['approval.json'].verificationSha256 = 'f'.repeat(64) },
    ]
    expect(mutations.every((mutate) => {
      const changed = structuredClone(complete); mutate(changed)
      return !validFinalV2Package({ files: changed, rate })
    })).toBe(true)
    expect(canonicalJson(complete)).not.toMatch(/password|secret|credential/i)
  })
})

describe('real E2 CLI routing', () => {
  it('reaches the non-protected implementation and rejects malformed commands as usage', {
    timeout: SMALL_BINARY_TIMEOUT_MS + 2 * BASH_TIMEOUT_MS + 5000,
  }, () => {
    const root = resolve(import.meta.dirname, '../../../../../')
    const script = 'skills/customer-defect-triage/scripts/run.sh'
    const canonical = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).stdout.trim()
    const prepare = spawnSync('bash', [script, 'prepare-real-observation-capture', '--source-manifest', `${canonical}/gates/stage-1/eyeball/E1/reconciliation.json`,
      '--exact-commit', head, '--output-dir', `${canonical}/gates/stage-2/attempts/v2/real/E2`], { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(prepare.status).toBe(3); expect(prepare.stderr).toMatch(/^(?:AMENDMENT_V6_INVALID|BOUND_ANCESTOR_RACED)\n$/)
    const malformed = spawnSync('bash', [script, 'prepare-real-observation-capture', '--source-manifest'], { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(malformed.status).toBe(1); expect(malformed.stderr).toContain('REAL_E2_USAGE')
  })
})
