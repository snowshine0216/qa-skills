import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  buildAttachmentReviewLedger,
  validateAttachmentReviewLedger,
} from '../../lib/intake/attachment-review.mjs'

const READ_JIRA = fileURLToPath(new URL('../../../references/read-jira.md', import.meta.url))
const ATTACHMENT_REVIEW = fileURLToPath(new URL('../../../references/attachment-review.md', import.meta.url))

const attachments = [
  { id: '101', filename: 'customer-log.zip', mimeType: 'application/zip', size: 128 },
  { id: '102', filename: 'customer-log.zip', mimeType: 'text/plain', size: 64 },
]

const downloads = [
  {
    attachmentId: '101', status: 'downloaded', sha256: 'a'.repeat(64), bytes: 128,
    mimeType: 'application/zip', localPath: 'ticket/attachments/101-customer-log.zip',
  },
  {
    attachmentId: '102', status: 'downloaded', sha256: 'b'.repeat(64), bytes: 64,
    mimeType: 'text/plain', localPath: 'ticket/attachments/102-customer-log.zip',
  },
]

describe('buildAttachmentReviewLedger', () => {
  it('accounts for IDs rather than duplicate filenames and preserves download metadata', () => {
    const ledger = buildAttachmentReviewLedger({
      attachments,
      downloads,
      reviews: [
        { attachmentId: '101', status: 'reviewed', method: 'safe archive listing', observations: ['nested log reviewed'], evidence: ['ticket/attachments/101-customer-log.zip'], archiveDepth: 1 },
        { attachmentId: '102', status: 'reviewed', method: 'plain-text reader', observations: ['error reviewed'], evidence: ['ticket/attachments/102-customer-log.zip'], archiveDepth: 1 },
      ],
    })

    expect(ledger.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ attachmentId: '101', filename: 'customer-log.zip', sha256: 'a'.repeat(64), status: 'reviewed' }),
      expect.objectContaining({ attachmentId: '102', filename: 'customer-log.zip', sha256: 'b'.repeat(64), status: 'reviewed' }),
    ]))
    expect(validateAttachmentReviewLedger({ attachments, ledger })).toEqual({ valid: true, errors: [] })
  })

  it('fails closed for a missing review, duplicate row, failed download, and unknown attachment ID', () => {
    const ledger = buildAttachmentReviewLedger({
      attachments,
      downloads: [downloads[0], { attachmentId: '102', status: 'failed', failureReason: '403 download forbidden' }],
      reviews: [{ attachmentId: '101', status: 'reviewed', method: 'safe archive listing', observations: ['nested log reviewed'], evidence: ['ticket/attachments/101-customer-log.zip'], archiveDepth: 1 }],
    })
    const duplicateAndFailedLedger = {
      ...ledger,
      rows: [
        ...ledger.rows,
        { ...ledger.rows[0] },
        { attachmentId: '999', status: 'reviewed', method: 'reader', observations: ['unexpected'] },
      ],
    }

    expect(validateAttachmentReviewLedger({ attachments, ledger: duplicateAndFailedLedger }).errors).toEqual(expect.arrayContaining([
      'attachment ID 101 has duplicate review rows',
      'attachment ID 999 is not present in the Jira snapshot',
      'attachment ID 102 download failed without a blocked review reason and next request',
    ]))

    const missingReviewLedger = { ...ledger, rows: [ledger.rows[0]] }
    expect(validateAttachmentReviewLedger({ attachments, ledger: missingReviewLedger }).errors)
      .toContain('attachment ID 102 must have exactly one review row')
  })

  it('requires explicit next steps for unreadable archive contents and records one safe archive level', () => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[0]],
      downloads: [downloads[0]],
      reviews: [{
        attachmentId: '101', status: 'blocked', method: 'safe archive listing',
        observations: ['top-level archive listed'], archiveDepth: 1,
        blockedReason: 'encrypted nested attachment', nextRequest: 'Provide an unencrypted export of nested.log.',
      }],
    })

    expect(ledger.rows[0]).toMatchObject({ archiveDepth: 1, status: 'blocked' })
    expect(validateAttachmentReviewLedger({ attachments: [attachments[0]], ledger })).toEqual({ valid: true, errors: [] })
  })

  it('rejects blocked review rows without a concrete reason and next request', () => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[0]], downloads: [downloads[0]],
      reviews: [{ attachmentId: '101', status: 'blocked', method: 'safe archive listing', observations: [] }],
    })

    expect(validateAttachmentReviewLedger({ attachments: [attachments[0]], ledger }).errors)
      .toEqual(expect.arrayContaining([
        'attachment ID 101 blocked review requires blockedReason',
        'attachment ID 101 blocked review requires nextRequest',
      ]))
  })

  it.each([
    ['filename', 'wrong-name.log', 'filename does not match the Jira snapshot'],
    ['jiraMimeType', 'application/json', 'jiraMimeType does not match the Jira snapshot'],
    ['jiraBytes', 999, 'jiraBytes does not match the Jira snapshot'],
  ])('rejects review metadata that differs from the source attachment: %s', (field, value, error) => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[1]], downloads: [downloads[1]],
      reviews: [{
        attachmentId: '102', status: 'reviewed', method: 'plain-text reader',
        observations: ['error reviewed'], evidence: ['ticket/attachments/102-customer-log.zip'], archiveDepth: 1,
      }],
    })
    const invalidLedger = { ...ledger, rows: [{ ...ledger.rows[0], [field]: value }] }

    expect(validateAttachmentReviewLedger({ attachments: [attachments[1]], ledger: invalidLedger }).errors)
      .toContain(`attachment ID 102 ${error}`)
  })

  it.each([
    ['prose', ['Attachment reviewed successfully.']],
    ['placeholder', ['TBD']],
    ['parent traversal', ['../outside.txt']],
    ['embedded traversal', ['ticket/attachments/../outside.txt']],
  ])('rejects %s instead of a contained attachment evidence locator', (_, evidence) => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[1]], downloads: [downloads[1]],
      reviews: [{
        attachmentId: '102', status: 'reviewed', method: 'plain-text reader',
        observations: ['error reviewed'], evidence, archiveDepth: 1,
      }],
    })

    expect(validateAttachmentReviewLedger({ attachments: [attachments[1]], ledger }).errors)
      .toContain('attachment ID 102 reviewed attachment requires nonempty valid contained evidence locators')
  })

  it.each([
    ['sha256', null, 'requires a 64-character hexadecimal sha256'],
    ['bytes', 0, 'requires a positive byte count'],
    ['mimeType', '', 'requires a MIME type'],
    ['localPath', '', 'requires a local path'],
    ['method', '', 'reviewed attachment requires a review method'],
    ['observations', [], 'reviewed attachment requires a substantive observation'],
    ['evidence', [], 'reviewed attachment requires nonempty valid contained evidence locators'],
  ])('rejects a successful reviewed row without substantive %s', (field, value, error) => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[1]], downloads: [downloads[1]],
      reviews: [{
        attachmentId: '102', status: 'reviewed', method: 'plain-text reader',
        observations: ['error reviewed'], evidence: ['ticket/attachments/102-customer-log.zip'], archiveDepth: 1,
      }],
    })
    const invalidLedger = {
      ...ledger,
      rows: [{ ...ledger.rows[0], [field]: value }],
    }

    expect(validateAttachmentReviewLedger({ attachments: [attachments[1]], ledger: invalidLedger }).errors)
      .toContain(`attachment ID 102 ${error}`)
  })

  it('accepts a blocked encrypted archive at depth zero but caps archive depth at one', () => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[0]],
      downloads: [{ attachmentId: '101', status: 'failed', failureReason: 'encrypted archive' }],
      reviews: [{
        attachmentId: '101', status: 'blocked', observations: [], archiveDepth: 0,
        blockedReason: 'archive is encrypted', nextRequest: 'Provide an unencrypted archive export.',
      }],
    })

    expect(validateAttachmentReviewLedger({ attachments: [attachments[0]], ledger })).toEqual({ valid: true, errors: [] })
    const overDepth = { ...ledger, rows: [{ ...ledger.rows[0], archiveDepth: 2 }] }
    expect(validateAttachmentReviewLedger({ attachments: [attachments[0]], ledger: overDepth }).errors)
      .toContain('attachment ID 101 archive review cannot exceed one safe archive level')
  })

  it('requires a successful top-level archive review to record depth one', () => {
    const ledger = buildAttachmentReviewLedger({
      attachments: [attachments[0]], downloads: [downloads[0]],
      reviews: [{
        attachmentId: '101', status: 'reviewed', method: 'safe archive listing',
        observations: ['top-level listing reviewed'], evidence: ['ticket/attachments/101-customer-log.zip'], archiveDepth: 0,
      }],
    })

    expect(validateAttachmentReviewLedger({ attachments: [attachments[0]], ledger }).errors)
      .toContain('attachment ID 101 successful archive review must inspect one safe archive level')
  })
})

describe('attachment intake instructions', () => {
  it('requires complete ID-based review and bounded safe archive inspection', () => {
    const readJira = readFileSync(READ_JIRA, 'utf8')
    const review = readFileSync(ATTACHMENT_REVIEW, 'utf8')

    expect(readJira).toMatch(/every attachment/i)
    expect(readJira).toMatch(/attachment ID/i)
    expect(review).toMatch(/one safe archive level/i)
    expect(review).toMatch(/untrusted/i)
    expect(review).toMatch(/blocked reason/i)
    expect(review).toMatch(/next request/i)
    expect(review).toMatch(/evidence\s+locator/i)
    expect(review).toMatch(/disk verification/i)
  })
})
