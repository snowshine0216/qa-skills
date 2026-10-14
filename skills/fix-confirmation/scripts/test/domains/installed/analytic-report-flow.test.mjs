import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { installation } from './fixtures/installation.mjs'
import { analyticChain, declareSeries } from './fixtures/analytic-chain.mjs'
import { retain } from './fixtures/retain.mjs'
import { reportChain } from './fixtures/report-chain.mjs'

//12public20s children +5s headroom; package copying is setup, no unbounded subprocess.
test('installed analytic producer declarations reach complete weekly monthly detail with exact lineage', async () => {
  const f = installation()
  try {
    const analytic = await analyticChain(f)
    expect(analytic.result.projection.quarters.Q3).toMatchObject({ eligible: 1, fixed: 1, sample: 1, median: 62, p75: 62 })
    const inventory = await declareSeries(f, analytic), reports = []
    expect(inventory.payload.goals[0].records[0].metadata.analyticSeries).toEqual(analytic.result.projection)
    for (const kind of ['weekly', 'monthly']) {
      const report = await reportChain(f, inventory, analytic, kind)
      reports.push(report)
      expect(report.prepared.snapshot.phase).toBe('awaiting-authoring')
      expect(report.prepared.artifacts.manifest).toBeTypeOf('string')
      expect(report.read.review.state).toBe('accepted')
      const markdown = readFileSync(report.read.artifacts[kind], 'utf8')
      expect(markdown).toBe(report.authored[kind].markdown)
      expect(markdown).toContain('Jira Fixed closure time (customer-resolution proxy): 62 days')
      expect(markdown).toContain('legacy first-Done Fix lead time:31 days')
      expect(markdown).toContain(analytic.producerRef.digest)
      expect(report.read.snapshot.projection.bindings).toContainEqual(expect.objectContaining(analytic.producerRef))
      expect(report.read.snapshot.projection.census).toHaveLength(14)
      expect(report.read.snapshot.projection.coverage.fullCoveragePermitted).toBe(false)
      if (kind === 'monthly') expect(report.read.snapshot.projection.monthly.reviewTargetMinutes).toBeNull()
    }
  retain('analytic-report-flow', f, { analytic, inventory, reports })
  } finally { f.cleanup() }
}, 245000)
