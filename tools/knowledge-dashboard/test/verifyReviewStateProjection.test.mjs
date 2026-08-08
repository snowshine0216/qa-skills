import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const runVerifier = root => execFileSync(
  process.execPath,
  [join(import.meta.dirname, 'verifyReviewStateProjection.mjs'), '--fixture', root],
  { timeout: NODE_TIMEOUT_MS },
)

describe('review projection verifier', () => {
  it('runs against complete fixtures and emits a digest report', () => {
    const root = mkdtempSync(join(tmpdir(), 'review-verifier-'))
    cpSync(join(import.meta.dirname, 'fixtures', 'review-center'), root, { recursive: true })
    const tornBefore = readFileSync(join(root, 'journal-torn.jsonl'))
    runVerifier(root)
    const report = JSON.parse(readFileSync(join(root, 'rebuild-report.json'), 'utf8'))
    expect(report.after_projection_digest).toBe(report.before_projection_digest)
    expect(report).toMatchObject({
      before_projection_digest: expect.any(String),
      after_projection_digest: expect.any(String),
      projections_equal: true,
      malformed_complete_record: {
        diagnostics: { type: 'JournalIntegrityError', code: 'JOURNAL_INTEGRITY_ERROR', first_invalid_record: 0, byte_offset: 0, boundary: 'committed-record' },
        first_invalid_record: 0,
        byte_offset: 0,
        quarantine_path: expect.any(String),
      },
      torn_tail: {
        diagnostics: { type: 'unterminated-tail', code: 'JOURNAL_TORN_TAIL', first_invalid_record: 0, byte_offset: 0, boundary: 'unterminated-tail' },
        first_invalid_record: 0,
        byte_offset: 0,
        original_quarantine_path: expect.any(String),
        suffix_quarantine_path: expect.any(String),
      },
    })
    expect(readFileSync(join(root, 'journal-torn.jsonl'))).toEqual(tornBefore)
    rmSync(root, { recursive: true, force: true })
  })

  it('can run twice against the same fixture copy', { timeout: 45_000 }, () => {
    const root = mkdtempSync(join(tmpdir(), 'review-verifier-repeat-'))
    try {
      cpSync(join(import.meta.dirname, 'fixtures', 'review-center'), root, { recursive: true })
      runVerifier(root)
      runVerifier(root)
      const report = JSON.parse(readFileSync(join(root, 'rebuild-report.json'), 'utf8'))
      expect(report.projections_equal).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
