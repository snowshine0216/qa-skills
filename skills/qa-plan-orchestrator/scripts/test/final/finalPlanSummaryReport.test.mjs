// Characterization test for the pure report-rendering logic extracted out
// of finalPlanSummary.mjs (module decomposition batch 1b). Pins
// buildFinalPlanSummaryReport's behavior through its own new leaf-module
// export surface; generateFinalPlanSummary (the I/O orchestrator that
// writes this string to disk) keeps its own coverage in
// finalPlanSummary.pendingReview.test.mjs unchanged.
import { describe, it, expect } from 'vitest'
import { buildFinalPlanSummaryReport, parsePlanStats, extractDeveloperSmokeRows, buildDeveloperSmokeMarkdown } from '../../lib/final/finalPlanSummaryReport.mjs'

const FEATURE_ID = 'BCIN-8337'
const PLAN_CONTENT = 'Feature QA Plan\n- EndToEnd\n    * <P1> scenario\n    * <P2> another scenario\n'

describe('parsePlanStats', () => {
  it('counts P1/P2 scenarios and groups them by top-layer section', () => {
    const stats = parsePlanStats(PLAN_CONTENT)
    expect(stats.totalScenarios).toBe(2)
    expect(stats.p1Count).toBe(1)
    expect(stats.p2Count).toBe(1)
    expect(stats.byTopLayer.EndToEnd).toBe(2)
  })
})

describe('extractDeveloperSmokeRows', () => {
  it('extracts only P1 and ANALOG-GATE rows', () => {
    const rows = extractDeveloperSmokeRows(PLAN_CONTENT)
    expect(rows).toHaveLength(1)
    expect(rows[0].source).toBe('P1')
    expect(rows[0].section).toBe('EndToEnd')
  })
})

describe('buildDeveloperSmokeMarkdown', () => {
  it('renders a markdown table with a row per developer smoke entry', () => {
    const rows = extractDeveloperSmokeRows(PLAN_CONTENT)
    const md = buildDeveloperSmokeMarkdown({ featureId: FEATURE_ID, rows, generatedAt: '2026-07-21T00:00:00.000Z' })
    expect(md).toContain(`# Developer Smoke Test (${FEATURE_ID})`)
    expect(md).toContain('| [ ] | P1 | EndToEnd | scenario |')
  })

  it('renders a placeholder row when there are no P1/ANALOG-GATE scenarios', () => {
    const md = buildDeveloperSmokeMarkdown({ featureId: FEATURE_ID, rows: [], generatedAt: '2026-07-21T00:00:00.000Z' })
    expect(md).toContain('No P1 or [ANALOG-GATE] scenarios detected')
  })
})

describe('buildFinalPlanSummaryReport', () => {
  it('renders the Final Plan Summary markdown report with stats table and plan details', () => {
    const report = buildFinalPlanSummaryReport({
      featureId: FEATURE_ID,
      planContent: PLAN_CONTENT,
      finalPath: '/abs/qa_plan_final.md',
      generatedAt: '2026-07-21T00:00:00.000Z',
    })
    expect(report).toContain('# Final Plan Summary Complete')
    expect(report).toContain('| Total Scenarios | 2 |')
    expect(report).toContain(`| ${FEATURE_ID} |`)
    expect(report).toContain('/abs/qa_plan_final.md')
  })

  it('emits a dedicated Pending Capability Review section when pendingReview is present', () => {
    const PENDING = { slug: 'capability-matrix-a1b2c3d4', path: 'knowledge/domain/capability-matrix-a1b2c3d4.md' }
    const report = buildFinalPlanSummaryReport({
      featureId: FEATURE_ID,
      planContent: PLAN_CONTENT,
      finalPath: '/abs/qa_plan_final.md',
      generatedAt: '2026-07-21T00:00:00.000Z',
      pendingReview: PENDING,
    })
    expect(report).toContain('## Pending Capability Review')
    expect(report).toContain(PENDING.slug)
  })
})
