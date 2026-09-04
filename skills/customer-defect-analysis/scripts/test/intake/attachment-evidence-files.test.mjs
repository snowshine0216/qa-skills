import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import {
  assertAttachmentEvidenceFiles,
  validateAttachmentEvidenceFiles,
} from '../../lib/intake/attachment-evidence-files.mjs'

const temporaryDirectories = []

function tempRunRoot() {
  const runRoot = mkdtempSync(join(tmpdir(), 'cda-attachment-evidence-'))
  temporaryDirectories.push(runRoot)
  return runRoot
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function reviewedRow(overrides = {}) {
  const content = 'reviewed customer evidence'
  return {
    attachmentId: '101', downloadStatus: 'downloaded', status: 'reviewed',
    localPath: 'ticket/attachments/101-log.txt', bytes: Buffer.byteLength(content), sha256: sha256(content),
    ...overrides,
  }
}

function ledger(row) {
  return { rows: [row] }
}

function writeEvidence(runRoot, path = 'ticket/attachments/101-log.txt', content = 'reviewed customer evidence') {
  const target = join(runRoot, path)
  mkdirSync(join(target, '..'), { recursive: true })
  writeFileSync(target, content)
  return target
}

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop(), { recursive: true, force: true })
  }
})

describe('attachment evidence file preflight', () => {
  it('accepts a downloaded and reviewed regular file with matching byte count and hash', () => {
    const runRoot = tempRunRoot()
    writeEvidence(runRoot)

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: ledger(reviewedRow()) }))
      .toEqual({ valid: true, errors: [] })
    expect(() => assertAttachmentEvidenceFiles({ runRoot, ledger: ledger(reviewedRow()) })).not.toThrow()
  })

  it.each([
    ['traversal', reviewedRow({ localPath: '../outside.txt' }), 'attachment ID 101 localPath escapes the run root'],
    ['absolute path', reviewedRow({ localPath: '/tmp/outside.txt' }), 'attachment ID 101 localPath must be run-root-relative'],
    ['missing file', reviewedRow(), 'attachment ID 101 localPath does not exist'],
    ['byte mismatch', reviewedRow({ bytes: 1 }), 'attachment ID 101 byte count does not match localPath'],
    ['hash mismatch', reviewedRow({ sha256: 'a'.repeat(64) }), 'attachment ID 101 sha256 does not match localPath'],
  ])('rejects %s evidence', (_name, row, error) => {
    const runRoot = tempRunRoot()
    if (_name !== 'missing file') writeEvidence(runRoot)

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: ledger(row) }).errors).toContain(error)
  })

  it('rejects a symlink even when it targets a regular file inside the run root', () => {
    const runRoot = tempRunRoot()
    const target = writeEvidence(runRoot, 'ticket/attachments/target.txt')
    const link = join(runRoot, 'ticket/attachments/101-log.txt')
    symlinkSync(target, link)

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: ledger(reviewedRow()) }).errors)
      .toContain('attachment ID 101 localPath must not be a symlink')
  })

  it('rejects a regular file reached through an intermediate symlink outside the run root', () => {
    const runRoot = tempRunRoot()
    const outside = mkdtempSync(join(tmpdir(), 'cda-attachment-outside-'))
    temporaryDirectories.push(outside)
    writeEvidence(outside, 'attachments/101-log.txt')
    mkdirSync(join(runRoot, 'ticket'), { recursive: true })
    symlinkSync(join(outside, 'attachments'), join(runRoot, 'ticket/attachments'))

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: ledger(reviewedRow()) }).errors)
      .toContain('attachment ID 101 localPath resolves outside the run root')
  })

  it.each([
    ['a missing review artifact', ['analysis/missing-review.md'], 'attachment ID 101 review evidence does not exist: analysis/missing-review.md'],
    ['a traversal review locator', ['../outside-review.md'], 'attachment ID 101 review evidence escapes the run root: ../outside-review.md'],
  ])('rejects %s at the publish boundary', (_name, evidence, error) => {
    const runRoot = tempRunRoot()
    writeEvidence(runRoot)

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: ledger(reviewedRow({ evidence })) }).errors)
      .toContain(error)
  })

  it('rejects review evidence reached through an intermediate symlink outside the run root', () => {
    const runRoot = tempRunRoot()
    const outside = mkdtempSync(join(tmpdir(), 'cda-review-outside-'))
    temporaryDirectories.push(outside)
    writeEvidence(runRoot)
    writeEvidence(outside, 'review/review.md', 'outside review evidence')
    symlinkSync(join(outside, 'review'), join(runRoot, 'analysis'))

    expect(validateAttachmentEvidenceFiles({
      runRoot,
      ledger: ledger(reviewedRow({ evidence: ['analysis/review.md'] })),
    }).errors).toContain('attachment ID 101 review evidence resolves outside the run root: analysis/review.md')
  })

  it('validates a downloaded file even when its review is blocked', () => {
    const runRoot = tempRunRoot()
    writeEvidence(runRoot)
    const row = reviewedRow({ status: 'blocked', sha256: 'a'.repeat(64), archiveDepth: 0 })

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: ledger(row) }).errors)
      .toContain('attachment ID 101 sha256 does not match localPath')
  })

  it('requires failed or not-downloaded archives to retain archive depth zero', () => {
    const runRoot = tempRunRoot()
    const rows = [
      reviewedRow({ downloadStatus: 'failed', status: 'blocked', archiveDepth: 1 }),
      reviewedRow({ downloadStatus: 'missing', status: 'blocked', archiveDepth: 1 }),
    ]

    expect(validateAttachmentEvidenceFiles({ runRoot, ledger: { rows } }).errors).toEqual(expect.arrayContaining([
      'attachment ID 101 failed or not-downloaded archive requires archiveDepth 0',
    ]))
  })
})
