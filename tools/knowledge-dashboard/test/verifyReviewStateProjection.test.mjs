import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('review projection verifier', () => {
  it('runs against complete fixtures and emits a digest report', () => {
    const root = mkdtempSync(join(tmpdir(), 'review-verifier-'))
    cpSync(join(import.meta.dirname, 'fixtures', 'review-center'), root, { recursive: true })
    execFileSync(process.execPath, [join(import.meta.dirname, 'verifyReviewStateProjection.mjs'), '--fixture', root])
    const report = JSON.parse(readFileSync(join(root, 'rebuild-report.json'), 'utf8'))
    expect(report).toMatchObject({
      before_projection_digest: expect.any(String),
      after_projection_digest: expect.any(String),
      projections_equal: true,
      malformed_complete_record: {
        diagnostics: { type: 'JournalIntegrityError', record_index: 0, byte_offset: 0, boundary: 'committed-record' },
        record_index: 0,
        byte_offset: 0,
        quarantine_path: expect.any(String),
      },
      torn_tail: {
        diagnostics: { first_invalid_record: 0, byte_offset: 0, boundary: 'unterminated-tail' },
        record_index: 0,
        byte_offset: 0,
        quarantine_path: expect.any(String),
      },
    })
    rmSync(root, { recursive: true, force: true })
  })
})
