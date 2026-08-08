import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { REVIEW_CENTER_EVIDENCE_PATHS, verifyVerificationReceipt } from './verificationReceipt.mjs'
import {
  parseVerificationReceiptArguments,
  writeReviewCenterVerificationReceipt,
} from './writeReviewCenterVerificationReceipt.mjs'

const roots = []
const commit = 'a'.repeat(40)
const command = 'npx vitest run focused --reporter=json'
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'review-center-receipt-'))
  roots.push(root)
  REVIEW_CENTER_EVIDENCE_PATHS.forEach(path => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), path === 'unit-results.json'
      ? JSON.stringify({ success: true, numPassedTests: 37, numFailedTests: 0 })
      : `evidence:${path}\n`)
  })
  return root
}
const evidenceFiles = root => Object.fromEntries(REVIEW_CENTER_EVIDENCE_PATHS.map(path => [path, readFileSync(join(root, path))]))

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('writeReviewCenterVerificationReceipt', () => {
  it('accepts exactly root, commit, and command arguments', () => {
    expect(parseVerificationReceiptArguments(['--root', '/evidence', '--commit', commit, '--command', command]))
      .toEqual({ root: '/evidence', commit, command })
    expect(() => parseVerificationReceiptArguments(['--root', '/evidence', '--commit', commit])).toThrow(/arguments/i)
    expect(() => parseVerificationReceiptArguments(['--root', '/evidence', '--commit', commit, '--command', command, '--extra', 'x'])).toThrow(/arguments/i)
    expect(() => parseVerificationReceiptArguments(['--root', '/evidence', '--commit', 'short', '--command', command])).toThrow(/commit/i)
  })

  it('writes an exact commit-bound receipt and ignores unrelated files', async () => {
    const root = freshRoot()
    writeFileSync(join(root, 'unrelated-debug.txt'), 'ignored')

    const receipt = await writeReviewCenterVerificationReceipt({
      root, commit, command, timestamp: '2026-08-08T00:00:00.000Z',
    })

    expect(receipt).toMatchObject({ commit, command, exit_status: 0, counts: { passed: 37, failed: 0 } })
    expect(receipt.evidence_manifest.files.map(file => file.path)).toEqual(REVIEW_CENTER_EVIDENCE_PATHS)
    expect(verifyVerificationReceipt(receipt, { commit, evidenceFiles: evidenceFiles(root) })).toBe(true)
    expect(JSON.parse(readFileSync(join(root, 'verification-receipt.json'), 'utf8'))).toEqual(receipt)
  })

  it('rejects missing and zero-byte canonical evidence', async () => {
    const missingRoot = freshRoot()
    rmSync(join(missingRoot, 'review-center-queue.png'))
    await expect(writeReviewCenterVerificationReceipt({ root: missingRoot, commit, command })).rejects.toThrow(/review-center-queue\.png/)

    const emptyRoot = freshRoot()
    writeFileSync(join(emptyRoot, 'a11y.json'), '')
    await expect(writeReviewCenterVerificationReceipt({ root: emptyRoot, commit, command })).rejects.toThrow(/a11y\.json/)
  })

  it('makes later evidence tampering fail receipt verification', async () => {
    const root = freshRoot()
    const receipt = await writeReviewCenterVerificationReceipt({ root, commit, command })
    writeFileSync(join(root, 'results.json'), 'tampered')

    expect(verifyVerificationReceipt(receipt, { commit, evidenceFiles: evidenceFiles(root) })).toBe(false)
  })
})
