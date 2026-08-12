import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { postValidatePhase5a } from '../../lib/postValidate/postValidatePhase5a.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { reviewRoundPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

describe('legacy Phase5a boundary replay', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('halts without modifying or archiving the receipt-pinned accepted draft', async () => {
    const featureId = 'TEST-LEGACY-REPLAY'
    runDir = mkdtempSync(join(tmpdir(), 'legacy-replay-'))
    mkdirSync(join(runDir, 'context')); mkdirSync(join(runDir, 'drafts'))
    const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 1 })
    const before = '- Sorting\n    - A\n        - <P1> alpha\n            - step\n'
    const after = '- Sorting\n    - A\n        - <P1> changed\n            - step\n'
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), before)
    writeFileSync(paths.draft, after); writeFileSync(paths.reviewOutput, 'review'); writeFileSync(paths.refactorOutput, 'refactor')
    writeFileSync(paths.reviewNotes, '# Review Notes\n'); writeFileSync(paths.reviewDelta, '## Final Disposition\n- return phase5a\n')
    const receipt = { sources: [{ role: 'phase5a_draft', relative_path: 'drafts/qa_plan_phase5a_r1.md', sha256: createHash('sha256').update(after).digest('hex') }] }
    writeFileSync(join(runDir, 'context', 'legacy_review_backedge_migration_v1.json'), JSON.stringify(receipt))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, phase5a_round: 1, phase5a_disk_round: 1, latest_draft_path: paths.draft, review_transition: { action: 'revalidate_current' }, legacy_review_backedge_migration: { receipt_path: 'context/legacy_review_backedge_migration_v1.json', status: 'normalized' } }))
    const state = await loadState(featureId, runDir)
    await expect(postValidatePhase5a(featureId, runDir, state)).rejects.toThrow('HALT_LEGACY_REVIEW_REVALIDATION')
    expect(readFileSync(paths.draft, 'utf8')).toBe(after)
    expect(existsSync(paths.reviewOutput)).toBe(true)
    expect(readdirSync(runDir).filter(name => name.includes('.rejected-') || name.includes('_r2.'))).toEqual([])
  })
})
