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
    expect(JSON.parse(readFileSync(join(root, 'rebuild-report.json'), 'utf8')).digest).toMatch(/^sha256:/)
    rmSync(root, { recursive: true, force: true })
  })
})
