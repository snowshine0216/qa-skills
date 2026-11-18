import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { dryRunSummary } from '../../../lib/readers/jira/jiraDryRun.mjs'
import { readJira } from '../../../lib/readers/jira/index.mjs'
import { makeScenario } from './scenario.mjs'

let scenario
afterEach(() => scenario?.cleanup())

describe('dryRunSummary', () => {
  it('reports counts from a fake read (no network)', async () => {
    scenario = makeScenario()
    const out = await readJira({ readAt: '2026-11-14T10:00:00.000Z', scriptPath: scenario.scriptPath, timeoutMs: BASH_TIMEOUT_MS })
    const summary = dryRunSummary(out, { ms: 5 })
    expect(summary).toMatchObject({
      receipt: { status: 'ok', calls: 9 }, // includes the TC-id text search
      aiIssues: 4,
      aiByProject: { BCIN: 3, BCFR: 1 },
      defectRows: 7,
      verify: { rows: 3, byLabel: { pass: 2, none: 1 }, eligible: 2, eligibleWithLabel: 1 },
      ownedFeatures: 3,
      defectsOnOwnedFeatures: { total: 7, ai: 3, nonAi: 4 },
      escapes: [],
      escapeRows: 7,
      displayFields: { defectsWithSummary: 0, defectsWithAssignee: 0, featureRows: 0 },
      runtimeMs: 5,
    })
  }, 3 * BASH_TIMEOUT_MS)

  it('counts the defects with a summary or assignee and the feature rows (spec §4.8)', () => {
    const defect = (summary, assignee) => ({ lane: 'defect', facts: { summary, assignee } })
    const out = { rows: [defect('A', 'Ada'), defect('B', null), defect(null, null), { lane: 'feature', facts: {} }], receipts: [{ status: 'ok' }], notes: {}, quarantine: [], seenKeys: [] }
    expect(dryRunSummary(out, { ms: 1 }).displayFields).toEqual({ defectsWithSummary: 2, defectsWithAssignee: 1, featureRows: 1 })
  })
})
