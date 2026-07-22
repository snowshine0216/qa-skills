// Mirrored leaf test for scripts/lib/postValidate/draftBoundaryHelpers.mjs —
// draft-boundary write helpers shared across postValidatePhase4b/4c/5a/5b/6.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  toParseLintValidation,
  autoStripDeadFixtures,
  applyPendingReviewNoticeAtBoundary,
} from '../../lib/postValidate/draftBoundaryHelpers.mjs'

describe('toParseLintValidation', () => {
  it('adapts an ok parseLintBaseline result to the { ok, failures, warnings } shape', () => {
    expect(toParseLintValidation({ ok: true, regions: [] })).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('renders one failure line per unparseable region, naming line + expected/got indent', () => {
    const lint = { ok: false, regions: [{ line: 7, expectedIndent: 'a multiple of 4 spaces', got: '3 spaces' }] }
    const result = toParseLintValidation(lint)
    expect(result.ok).toBe(false)
    expect(result.failures).toEqual(['parse-lint: line 7 expected a multiple of 4 spaces, got 3 spaces'])
  })
})

describe('autoStripDeadFixtures', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns content unchanged and does not touch the file when there are no dead fixtures', async () => {
    dir = mkdtempSync(join(tmpdir(), 'strip-fixtures-'))
    const path = join(dir, 'draft.md')
    const content = '# Plan\n\n- EndToEnd\n    * scenario\n'
    writeFileSync(path, content)
    const result = await autoStripDeadFixtures(path, content, 'phase6')
    expect(result).toBe(content)
    expect(readFileSync(path, 'utf8')).toBe(content) // never rewritten
  })

  it('strips a dead fixture row and rewrites the file with the stripped markdown', async () => {
    dir = mkdtempSync(join(tmpdir(), 'strip-fixtures-'))
    const path = join(dir, 'draft.md')
    const content = `## Pre-Requisites

### Reports
| Name | Shape | Purpose |
| --- | --- | --- |
| RPT_Used | grid | used in scenario |
| RPT_Dead | grid | never referenced |

- EndToEnd
    * scenario
        - Open RPT_Used
`
    writeFileSync(path, content)
    const result = await autoStripDeadFixtures(path, content, 'phase6')
    expect(result).not.toContain('RPT_Dead')
    expect(result).toContain('RPT_Used')
    expect(readFileSync(path, 'utf8')).toBe(result) // written back
  })
})

describe('applyPendingReviewNoticeAtBoundary', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns content unchanged and does not touch the file when task has no pending-review marker', async () => {
    dir = mkdtempSync(join(tmpdir(), 'pending-review-'))
    const path = join(dir, 'draft.md')
    const content = '- EndToEnd\n    * <P1> scenario\n'
    writeFileSync(path, content)
    const result = await applyPendingReviewNoticeAtBoundary(path, content, {}, 'BCIN-1')
    expect(result).toBe(content)
    expect(readFileSync(path, 'utf8')).toBe(content)
  })

  it('injects the pending-review notice and rewrites the file when task carries capability_draft_pending_review', async () => {
    dir = mkdtempSync(join(tmpdir(), 'pending-review-'))
    const path = join(dir, 'draft.md')
    const content = '- EndToEnd\n    * <P1> scenario\n'
    writeFileSync(path, content)
    const slug = 'capability-matrix-advanced-sort-a1b2c3d4'
    const task = { capability_draft_pending_review: { slug, path: `knowledge/domain/${slug}.md` } }
    const result = await applyPendingReviewNoticeAtBoundary(path, content, task, 'BCIN-1')
    expect(result).toContain(`Capability article ${slug} is an UNREVIEWED draft`)
    expect(readFileSync(path, 'utf8')).toBe(result)
  })
})
