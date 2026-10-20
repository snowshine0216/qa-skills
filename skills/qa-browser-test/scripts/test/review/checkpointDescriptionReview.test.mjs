import { it, expect } from 'vitest'
import { buildLocalReviewRequest } from '../../lib/review/reviewPromptBuilder.mjs'
import { localApplicableRubrics } from '../../lib/review/reviewRubrics.mjs'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'
it('review prompt supplies original resolved source indices and an explicit typed description failure contract', () => {
  const f = proseFixture(), unit = f.coverageManifest.execution_units[0]
  const built = buildLocalReviewRequest({ shard: { id: 'library-01', unitIds: [unit.id], text: renderUnitScaffold(unit, f.coverageManifest, f) },
    headerText: '', manifest: f.coverageManifest, parsedPlan: f.parsedPlan, objects: null, checkpointPresentation: f.checkpointPresentation,
    rubrics: localApplicableRubrics(), strategyTestRunDir: '/synthetic/strategy-test' })
  expect(built.prompt).toContain('"step_index":0')
  expect(built.prompt).toContain('rewrite_target')
  expect(built.prompt).toContain('check_ids')
})
