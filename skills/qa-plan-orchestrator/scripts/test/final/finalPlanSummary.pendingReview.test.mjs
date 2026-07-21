// Item 5.5: generateFinalPlanSummary gains an additional pendingReview param
// and emits a dedicated warning section in the summary markdown when present
// — never dependent on the plan content happening to carry the notice
// somewhere inside its first N characters.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateFinalPlanSummary } from '../../lib/final/finalPlanSummary.mjs'

const FEATURE_ID = 'BCIN-8337'
const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }
const PLAN_CONTENT = 'Feature QA Plan\n- EndToEnd\n    * <P1> scenario\n'

describe('generateFinalPlanSummary — pending-review warning section (Item 5.5)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('emits no pending-review section when pendingReview is absent (backward compatible)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'final-summary-'))
    const summaryPath = join(runDir, 'summary.md')
    await generateFinalPlanSummary({ featureId: FEATURE_ID, planContent: PLAN_CONTENT, finalPath: 'x/qa_plan_final.md', summaryPath })
    const report = readFileSync(summaryPath, 'utf8')
    expect(report).not.toMatch(/UNREVIEWED draft/)
  })

  it('emits a dedicated pending-review warning section naming the real slug when pendingReview is present', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'final-summary-'))
    const summaryPath = join(runDir, 'summary.md')
    await generateFinalPlanSummary({ featureId: FEATURE_ID, planContent: PLAN_CONTENT, finalPath: 'x/qa_plan_final.md', summaryPath, pendingReview: PENDING })
    const report = readFileSync(summaryPath, 'utf8')
    expect(report).toMatch(/## Pending Capability Review/)
    expect(report).toContain(PENDING.slug)
    expect(report).toContain('UNREVIEWED draft')
    expect(report).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${FEATURE_ID} --slug ${PENDING.slug}`)
  })

  it('the warning section is independent of plan length — present even with a very long plan whose first characters never mention it', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'final-summary-'))
    const summaryPath = join(runDir, 'summary.md')
    const longPlan = `Feature QA Plan\n${'- EndToEnd\n    * <P1> padding scenario\n'.repeat(200)}`
    await generateFinalPlanSummary({ featureId: FEATURE_ID, planContent: longPlan, finalPath: 'x/qa_plan_final.md', summaryPath, pendingReview: PENDING })
    const report = readFileSync(summaryPath, 'utf8')
    expect(report).toContain(PENDING.slug)
  })
})
