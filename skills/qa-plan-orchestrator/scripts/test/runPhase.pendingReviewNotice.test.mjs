// Item 5.5: applyPendingReviewNoticeAtBoundary is the small I/O wrapper every
// postValidatePhaseX function (4b, 4c, 5a, 5b, 6) calls at its own
// persisted-plan write boundary — deterministic injection via the pure
// renderer (capabilityPendingReviewNotice.mjs, already exhaustively unit
// tested), writing back to disk ONLY when the notice injection actually
// changed the bytes. Direct unit coverage here complements the full
// subprocess-level proof in refine.pendingReviewNotice.test.mjs (which drives
// the wiring end-to-end through --refine) — this repo's established pattern
// for phase-internal I/O helpers (see stripDeadFixtures.mjs, unit-tested
// standalone; runPhase.mjs's own postValidatePhaseX functions are not driven
// end-to-end anywhere in this test suite, precisely because their own
// fixture setup is prohibitively heavy).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyPendingReviewNoticeAtBoundary } from '../lib/postValidate/draftBoundaryHelpers.mjs'

const FEATURE_ID = 'BCIN-8337'
const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }

describe('applyPendingReviewNoticeAtBoundary (Item 5.5)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('returns content unchanged and does not write when task has no pending-review marker', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'boundary-notice-'))
    const draftPath = join(runDir, 'draft.md')
    const content = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    writeFileSync(draftPath, content)
    const result = await applyPendingReviewNoticeAtBoundary(draftPath, content, {}, FEATURE_ID)
    expect(result).toBe(content)
    expect(readFileSync(draftPath, 'utf8')).toBe(content) // untouched on disk
  })

  it('injects the notice and writes the draft back to disk when task carries the pending-review marker', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'boundary-notice-'))
    const draftPath = join(runDir, 'draft.md')
    const content = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    writeFileSync(draftPath, content)
    const task = { capability_draft_pending_review: PENDING }

    const result = await applyPendingReviewNoticeAtBoundary(draftPath, content, task, FEATURE_ID)

    expect(result).toContain(PENDING.slug)
    expect(result).toContain('UNREVIEWED draft')
    expect(readFileSync(draftPath, 'utf8')).toBe(result) // written back to disk
  })

  it('a second call with the same pending-review marker is a no-op write (idempotent, bytes unchanged)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'boundary-notice-'))
    const draftPath = join(runDir, 'draft.md')
    const content = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    writeFileSync(draftPath, content)
    const task = { capability_draft_pending_review: PENDING }

    const once = await applyPendingReviewNoticeAtBoundary(draftPath, content, task, FEATURE_ID)
    const twice = await applyPendingReviewNoticeAtBoundary(draftPath, once, task, FEATURE_ID)

    expect(twice).toBe(once)
    const occurrences = twice.split(PENDING.slug).length - 1
    expect(occurrences).toBeGreaterThan(0)
    // Every occurrence lives inside exactly one notice line — never duplicated.
    const noticeLineCount = twice.split('\n').filter((l) => l.includes('UNREVIEWED draft')).length
    expect(noticeLineCount).toBe(1)
  })
})
