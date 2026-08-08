import { describe, expect, it } from 'vitest'
import {
  createVerificationReceipt,
  REVIEW_CENTER_EVIDENCE_PATHS,
  verifyVerificationReceipt,
} from './verificationReceipt.mjs'

const evidenceFiles = () => Object.fromEntries(REVIEW_CENTER_EVIDENCE_PATHS.map(path => [path, Buffer.from(`evidence:${path}\n`)]))

describe('portable verification receipt', () => {
  it('binds every required evidence artifact and command result to the reviewed commit', () => {
    const files = evidenceFiles()
    const receipt = createVerificationReceipt({
      commit: 'a'.repeat(40), command: 'npx vitest run focused.test.mjs', exitStatus: 0,
      passed: 12, failed: 0, timestamp: '2026-08-08T00:00:00.000Z', evidenceFiles: files,
    })
    expect(receipt).toMatchObject({
      schema_version: 2, commit: 'a'.repeat(40), exit_status: 0, counts: { passed: 12, failed: 0 },
      evidence_manifest: {
        files: expect.arrayContaining(REVIEW_CENTER_EVIDENCE_PATHS.map(path => expect.objectContaining({ path, digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/) }))),
        digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      },
      receipt_digest: expect.stringMatching(/^sha256:/),
    })
    expect(verifyVerificationReceipt(receipt)).toBe(true)
    expect(verifyVerificationReceipt(receipt, { commit: 'a'.repeat(40), evidenceFiles: files })).toBe(true)
    expect(verifyVerificationReceipt(receipt, { commit: 'b'.repeat(40), evidenceFiles: files })).toBe(false)
    expect(verifyVerificationReceipt(receipt, {
      commit: 'a'.repeat(40), evidenceFiles: { ...files, 'a11y.json': Buffer.from('altered\n') },
    })).toBe(false)
    expect(verifyVerificationReceipt({ ...receipt, command: 'different' })).toBe(false)
  })
})
