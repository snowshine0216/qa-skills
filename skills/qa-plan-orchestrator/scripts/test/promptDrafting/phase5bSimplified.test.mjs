// Stage 4: simplified Phase 5b reviews the 4.5 draft without 5a-named inputs.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'
import {
  assertPhasePrerequisites,
  resolvePhasePaths,
  resolvePhasePrerequisiteFiles,
} from '../../lib/promptDrafting/phasePaths.mjs'
import { buildReviewRefactorAgent } from '../../lib/reviewLoop/refactorAgentBuilder.mjs'
import { validPlan } from '../../../benchmarks/dynamic-template-v5/test/fixtures.mjs'

const FEATURE_ID = 'SIMP-5B'
const V5_PHASE45_DRAFT = validPlan('v5-aliased-test-sha').replaceAll('BCIN-8194', FEATURE_ID)
let runDir
afterEach(() => {
  if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
})

function makeRunDir(task) {
  runDir = mkdtempSync(join(tmpdir(), 'phase5b-simplified-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'context', `artifact_lookup_${FEATURE_ID}.md`), '# lookup\n')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID, ...task }))
  return runDir
}

describe('simplified phase5b prompt inputs', () => {
  it('reviews the 4.5 draft and does not require 5a-named reads', async () => {
    const task = {
      generator: 'simplified',
      latest_draft_path: 'drafts/qa_plan_phase4_5_r1.md',
    }
    makeRunDir(task)
    const draft45 = join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md')
    writeFileSync(draft45, V5_PHASE45_DRAFT)

    await expect(assertPhasePrerequisites('phase5b', FEATURE_ID, runDir)).resolves.toBeUndefined()

    const review = await buildSinglePhaseReviewAgent('phase5b', FEATURE_ID, runDir, task)
    expect(review.inputDraftPath).toBe(draft45)
    expect(review.prompt).toContain(draft45)
    expect(review.prompt).toContain('Coverage Lens Dispositions')
    expect(review.prompt).not.toContain('foundational_readiness_')
    expect(review.prompt).not.toContain(`review_notes_${FEATURE_ID}`)
    expect(review.prompt).not.toContain(`review_delta_${FEATURE_ID}`)

    writeFileSync(join(runDir, 'context', `checkpoint_audit_${FEATURE_ID}_phase5b_r1.md`), '# audit\n')
    writeFileSync(join(runDir, 'context', `checkpoint_delta_${FEATURE_ID}_phase5b_r1.md`), '# delta\n')
    const refactor = await buildReviewRefactorAgent('phase5b', FEATURE_ID, runDir, task)
    expect(refactor.inputDraftPath).toBe(draft45)
    expect(refactor.prompt).toContain(`current_draft_path: ${draft45}`)
    expect(refactor.prompt).toContain('Write `## Usage` only in output_file (the refactor summary).')
    expect(refactor.prompt).toContain('output_draft_path must not contain `## Usage`')
  })

  it('falls back to the 4.5 r1 draft when latest_draft_path is empty', () => {
    const task = { generator: 'simplified' }
    makeRunDir(task)
    const paths = resolvePhasePaths('phase5b', FEATURE_ID, runDir, task)
    expect(paths.inputDraftPath).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'))
    expect(resolvePhasePrerequisiteFiles('phase5b', FEATURE_ID, runDir, task)).toEqual([
      join(runDir, 'context', `artifact_lookup_${FEATURE_ID}.md`),
      join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'),
    ])
  })
})

describe('comprehensive phase5b prompt inputs stay 5a-named', () => {
  it('still names 5a review notes, delta, and the foundation cert', async () => {
    const task = { latest_draft_path: 'drafts/qa_plan_phase5a_r1.md' }
    makeRunDir(task)
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# 5a\n')
    writeFileSync(join(runDir, 'context', `review_notes_${FEATURE_ID}.md`), '# notes\n')
    writeFileSync(join(runDir, 'context', `review_delta_${FEATURE_ID}.md`), '# delta\n')

    const review = await buildSinglePhaseReviewAgent('phase5b', FEATURE_ID, runDir, task)
    expect(review.prompt).toContain(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'))
    expect(review.prompt).toContain(`review_notes_${FEATURE_ID}`)
    expect(review.prompt).toContain(`review_delta_${FEATURE_ID}`)
    expect(review.prompt).toContain(`foundational_readiness_${FEATURE_ID}.json`)
  })
})
