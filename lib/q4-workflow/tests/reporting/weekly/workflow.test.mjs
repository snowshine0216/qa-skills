import { expect, test } from 'vitest'
import { runWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request, cutoff, preparedAt } from './fixtures/accepted-preview.mjs'

test('weekly invocation saves a source-bound partial checkpoint and requests paired authoring without inventing a draft', async () => {
  const fixture = await setup()
  try {
    const result = await runWeeklyAlignment(request(fixture.inventoryRef), { store: fixture.store })
    expect(result).toMatchObject({ exitCode: 0, status: 'awaiting-authoring', save: { verified: true },
      snapshot: { phase: 'awaiting-authoring', asOf: cutoff, preparedAt,
        period: { timezone: 'Asia/Shanghai', end: '2026-10-19T00:00:00+08:00', partial: true } } })
    expect(result.snapshot.projection.goals.map(goal => goal.name)).toEqual([
      'Customer Issue Process', 'Feature Quality Accountability', 'AI Utilization and Automation',
      'Learning & Capability', 'Quality & Release Cadence', 'Global Collaboration'])
    expect(result.snapshot.documents).toBeNull()
    expect(result.manifest.requests[0].dispatch.args.task).toContain('FINAL Markdown')
    expect(result.manifest.requests[0].dispatch.args.output_format).toBe('markdown')
    expect(result.snapshot.sourceSetDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(result.snapshot.communication.send.state).toBe('unknown')
  } finally { fixture.cleanup() }
})
