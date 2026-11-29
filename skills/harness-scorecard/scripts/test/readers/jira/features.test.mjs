// Feature rows (spec §4.8): the feature keys of the plan, run and author lanes, and the pure row
// builder for one fetched feature. Plus the inertness check: no metric counts the feature lane.
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { CATALOG } from '../../../lib/metrics/catalog.mjs'
import { breakdown, computeAll } from '../../../lib/metrics/compute.mjs'
import { FEATURE_FETCH_FIELDS, featureInputs, featureKeysOfRows, featureRow } from '../../../lib/readers/jira/features.mjs'
import { readJira } from '../../../lib/readers/jira/index.mjs'
import { defect, fix, tc } from '../../metrics/fixtures.mjs'
import { makeScenario } from './scenario.mjs'

const READ_AT = '2026-11-14T10:00:00.000Z'
const source = (kind) => ({ kind, ref: kind, hash: null, readAt: READ_AT })
const laneRow = (lane, id, facts, kind) => ({ id: `${lane}:${id}`, lane, date: '2026-11-10', project: null, view: null, job: null, model: null, facts, source: source(kind) })

const SOURCE_ROWS = [
  laneRow('plan-scenario', 'BCIN-9416-web:scenario:TC-01', { key: 'BCIN-9416', tc: 'TC-01', inPlan: true, inDraft: true }, 'qa-test-plan'),
  laneRow('plan-scenario', 'BCIN-9416-web:scenario:TC-02', { key: 'BCIN-9416', tc: 'TC-02', inPlan: false, inDraft: true }, 'qa-test-plan'),
  laneRow('run-finding', 'BCVE-11350_ios:r1:finding:1', { feature: 'BCVE-11350_ios', kind: 'finding', defectKey: 'BCIN-10815' }, 'qa-test-run'),
  laneRow('author-pr', 'BCIN-6386:pr:1', { key: 'BCIN-6386', merged: true }, 'author-task'),
]

const ISSUE = {
  key: 'BCIN-9416',
  fields: {
    summary: '  Library grid: resize columns  ',
    assignee: { accountId: 'acc-redacted', emailAddress: 'someone@example.invalid', displayName: 'Ada Lovelace' },
    fixVersions: [{ name: '26.12' }, { name: 'Never' }],
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    labels: ['web', 'ai-plan'],
    created: '2026-10-02T03:04:05.000-0400',
    description: 'Secret body',
  },
}

describe('featureKeysOfRows', () => {
  it('collects the feature keys of the plan, run and author lanes, sorted and unique', () => {
    expect(featureKeysOfRows(SOURCE_ROWS)).toEqual(['BCIN-6386', 'BCIN-9416', 'BCVE-11350'])
  })

  // SPEC-nft-feature-stage §2: an explore run names its feature too, so its Jira columns fill in.
  it('includes the key of a qa-test-explore run folder', () => {
    expect(featureKeysOfRows([laneRow('explore-run', 'BCIN-77:r1', { key: 'BCIN-77', run: 'r1' }, 'qa-test-explore')])).toEqual(['BCIN-77'])
  })

  it('ignores other lanes and rows with no feature key', () => {
    const rows = [defect('BCIN-1', { featureKeys: ['BCIN-77'] }), laneRow('plan-scenario', 'x', { key: 'no key here' }, 'qa-test-plan')]
    expect(featureKeysOfRows(rows)).toEqual([])
  })
})

describe('featureInputs (what the collector hands the Jira reader)', () => {
  it('keys from the fresh skill rows and the stored rows, so a Jira-only collect still finds them', () => {
    const storedFeature = featureRow('BCIN-6386', { ...ISSUE, key: 'BCIN-6386' }, READ_AT).row
    const stored = [SOURCE_ROWS[3], { ...storedFeature, revision: 2 }, defect('BCIN-1')]
    expect(featureInputs(SOURCE_ROWS.slice(0, 2), stored)).toEqual({ keys: ['BCIN-6386', 'BCIN-9416'], stored: [{ ...storedFeature, revision: 2 }] })
  })

  it('no rows: no keys and no stored features', () => {
    expect(featureInputs([], undefined)).toEqual({ keys: [], stored: [] })
  })
})

describe('featureRow', () => {
  it('builds feature:<KEY> with the minimal display facts only', () => {
    const result = featureRow('BCIN-9416', ISSUE, READ_AT)
    expect(result.ok).toBe(true)
    expect(result.row).toMatchObject({
      id: 'feature:BCIN-9416', lane: 'feature', date: '2026-10-02', project: 'BCIN', view: null, job: null, model: null,
      facts: { key: 'BCIN-9416', summary: 'Library grid: resize columns', assignee: 'Ada Lovelace', fixVersions: ['26.12', 'Never'], status: 'In Progress', labels: ['ai-plan', 'web'], project: 'BCIN' },
      source: { kind: 'jira-feature', ref: 'jira:BCIN-9416', readAt: READ_AT },
    })
    expect(result.row.source.hash).toMatch(/^sha256:/)
    expect(validateRow(result.row)).toEqual({ ok: true, errors: [] })
    expect(JSON.stringify(result.row)).not.toMatch(/Secret|acc-redacted|example\.invalid/)
  })

  it('missing optional fields become null or []; a missing created date uses the read day', () => {
    const { row } = featureRow('BCIN-1', { key: 'BCIN-1', fields: {} }, READ_AT)
    expect(row.facts).toEqual({ key: 'BCIN-1', summary: null, assignee: null, fixVersions: [], status: null, labels: [], project: 'BCIN' })
    expect(row.date).toBe('2026-11-14')
  })

  it('caps a long summary at 200 characters', () => {
    const { row } = featureRow('BCIN-1', { key: 'BCIN-1', fields: { summary: 'y'.repeat(300) } }, READ_AT)
    expect(row.facts.summary).toHaveLength(200)
  })

  it('a body with no fields object is not a feature row', () => {
    expect(featureRow('BCIN-1', { key: 'BCIN-1' }, READ_AT)).toEqual({ ok: false, reason: 'MISSING_FIELDS' })
    expect(featureRow('BCIN-1', null, READ_AT)).toEqual({ ok: false, reason: 'MISSING_FIELDS' })
  })

  it('fetches only the display fields (no description, no custom user fields)', () => {
    expect(FEATURE_FETCH_FIELDS.split(',')).toEqual(['summary', 'assignee', 'fixVersions', 'status', 'labels', 'created'])
  })
})

describe('the feature lane is inert: no metric counts it', () => {
  let scenario
  afterEach(() => scenario?.cleanup())

  it('every metric and every by-feature breakdown is identical with and without feature rows', async () => {
    scenario = makeScenario()
    const jira = await readJira({ readAt: READ_AT, scriptPath: scenario.scriptPath, timeoutMs: BASH_TIMEOUT_MS })
    const base = [...jira.rows, ...SOURCE_ROWS, tc('TC1001_01', { triage: 'possible-prod', hand: 'product' }), fix('TC1001_01'), defect('BCIN-500', { featureKeys: ['BCIN-9416'] })]
    const features = featureKeysOfRows(base).map((key) => featureRow(key, { ...ISSUE, key }, READ_AT).row)
    expect(features).toHaveLength(3)
    const options = { receipts: jira.receipts, asOf: '2026-11-14' }
    expect(computeAll([...base, ...features], options)).toEqual(computeAll(base, options))
    CATALOG.forEach(({ id }) => {
      expect(breakdown(id, [...base, ...features], { ...options, dim: 'feature' }), id).toEqual(breakdown(id, base, { ...options, dim: 'feature' }))
    })
  }, 3 * BASH_TIMEOUT_MS)
})
