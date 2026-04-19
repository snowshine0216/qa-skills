// Shared tmp-dir fixtures for promptBuilders tests.
// Callers are responsible for cleanup via rmSync(dir, { recursive: true, force: true }).
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Make a tmp run-dir scaffolded for buildSinglePhaseAgent tests:
// context/artifact_lookup_<featureId>.md + task.json carrying feature_id.
export function makeTaskTmpRunDir(featureId, { prefix = 'prompt-feedback-test-' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'context', `artifact_lookup_${featureId}.md`), '# lookup\n', 'utf8')
  writeFileSync(
    join(dir, 'task.json'),
    JSON.stringify({ feature_id: featureId, current_phase: '' }),
    'utf8',
  )
  return dir
}

// Make a tmp run-dir scaffolded for buildSinglePhaseReviewAgent tests — extends
// the task variant with the review_notes/review_delta/phase4b_r1/phase5a_r1
// prerequisites so phase5a and phase5b both pass assertPhasePrerequisites.
export function makeReviewTmpRunDir(featureId, { prefix = 'prompt-review-feedback-test-' } = {}) {
  const dir = makeTaskTmpRunDir(featureId, { prefix })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b draft\n', 'utf8')
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n', 'utf8')
  writeFileSync(join(dir, 'context', `review_notes_${featureId}.md`), '# review notes\n', 'utf8')
  writeFileSync(join(dir, 'context', `review_delta_${featureId}.md`), '# review delta\n', 'utf8')
  return dir
}
