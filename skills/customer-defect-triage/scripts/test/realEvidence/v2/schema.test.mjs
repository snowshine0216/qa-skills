import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { V2_FILES, validAuthority } from '../../../lib/realEvidence/v2/schema.mjs'
import { unavailableRateAuthority } from '../../../lib/realEvidence/v2/rateAuthority.mjs'

const oid = (value) => value.repeat(40)
const hash = (value) => value.repeat(64)
const authority = { amendment: { version: 'stage-2-trust-amendment/v1', seal: { path: 'gates/stage-2/trust-amendment/seal.json', sha256: hash('a') }, successorCommit: oid('b'), successorTree: oid('c') }, candidateCommit: oid('d'), candidateTree: oid('e'), a2PromptArtifact: { path: 'gates/stage-2/attempts/v2/automated/A2/sanitized-observation-evidence.json', sha256: hash('f') }, versionBundle: { id: hash('1'), sha256: hash('2') }, rateAuthority: { path: 'skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json', blob: oid('3'), sha256: hash('4') } }

describe('real E2 v2 contract', () => {
  it('defines the complete canonical file set and accepts only bound amendment authority', () => {
    expect(V2_FILES).toEqual(['manifest.json', 'dispatch-receipt.json', 'validated-result.json', 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json', 'sanitization-result.json', 'verification.json', 'approval.json'])
    expect(validAuthority(authority)).toBe(true)
    expect(validAuthority({ ...authority, candidateCommit: 'not-an-oid' })).toBe(false)
  })

  it('commits no-price authority rather than test-derived rates', async () => {
    const path = resolve(import.meta.dirname, '../../../../config/real-evidence/rate-authority-v2.json')
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(unavailableRateAuthority())
  })
})
