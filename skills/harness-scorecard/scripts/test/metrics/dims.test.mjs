// The `feature` and `pipeline` dimensions (SPEC-by-function §6). Pure.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { breakdown, computeOne } from '../../lib/metrics/compute.mjs'
import * as dims from '../../lib/metrics/dims.mjs'
import { NO_FEATURE, dimValues, featuresOf } from '../../lib/metrics/dims.mjs'
import { KNOWN_PIPELINES, pipelineOfView, withViewPipelines } from '../../lib/metrics/pipelineViews.mjs'
import { loadViewPipelines } from '../../lib/metrics/pipelineViewsIo.mjs'
import { rowPredicate } from '../../lib/metrics/filters.mjs'

const row = (lane, id, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-11-10', project: 'BCIN', view: null, job: null, model: null, source: { kind: 't', ref: 't', hash: null, readAt: 'x' }, facts, corrections: [], verdictOverride: null, ...extra })

describe('featuresOf (the Jira key, per lane)', () => {
  it.each([
    ['pipeline-tc', { tc: 'BCIN-9416_12' }, ['BCIN-9416']],
    ['pipeline-tc', { tc: 'TC85100_3' }, [NO_FEATURE]],
    ['formal', { kind: 'plan', folder: 'BCIN-6386-formal' }, ['BCIN-6386']],
    ['formal', { kind: 'pbt-run', featureKey: 'BCIN-6386', folder: null }, ['BCIN-6386']],
    ['formal', { kind: 'surface' }, [NO_FEATURE]],
    ['fix', { tc: 'BCDA-12_01' }, ['BCDA-12']],
    ['plan-scenario', { key: 'BCIN-1140' }, ['BCIN-1140']],
    ['author-pr', { key: 'BCIN-9' }, ['BCIN-9']],
    ['run-finding', { feature: 'BCIN-1140-web' }, ['BCIN-1140']],
    ['escape', { feature: null }, [NO_FEATURE]],
    ['defect', { featureKeys: ['BCIN-2', 'BCIN-1'] }, ['BCIN-1', 'BCIN-2']],
    ['verify', { featureKeys: [] }, [NO_FEATURE]],
  ])('%s %j → %j', (lane, facts, expected) => {
    expect(featuresOf(row(lane, 'x', facts))).toEqual(expected)
  })

  it('a session row takes the features settle recorded for the rows it paid for, never a guess from ids', () => {
    const session = row('session-usage', 'claude:s1', { attribution: { class: 'single', rowIds: ['run-finding:BCIN-1140-web:r1:expected:BCIN-10815'], features: ['BCIN-1140'] } })
    expect(featuresOf(session)).toEqual(['BCIN-1140'])
    expect(featuresOf(row('session-usage', 'claude:s2', { attribution: { class: 'single', rowIds: ['pipeline-tc:2026-11-06:JOB:BCIN-9416_12'] } }))).toEqual([NO_FEATURE])
  })

  // T39 (SPEC-records-only): a New feature test record's feature is context.jira_key (facts.jiraKey), else the
  // first Jira key of its folder, run id or round id prefix; a shared_session record is on the features of the
  // runs it lists (context.shared_runs). Other skills' keys are not features (a defect-verify key is a defect).
  it.each([
    ['qa-test-run', { jiraKey: 'BCIN-6386', runId: '20261117-1439' }, ['BCIN-6386']],
    ['qa-test-plan', { jiraKey: null, runId: 'BCIN-1140-android', context: { folder: 'BCIN-1140-android' } }, ['BCIN-1140']],
    ['qa-wdio-author', { jiraKey: null, runId: '20261121T073710Z-364a3d9d', roundId: '20261121T073710Z-364a3d9d', taskType: 'shared_session',
      context: { shared_runs: 'qa-wdio-author/BCVE-11350/runs/r1;qa-test-run/BCIN-2/runs/r2;qa-wdio-author/BCVE-11350/runs/r3' } }, ['BCIN-2', 'BCVE-11350']],
    ['qa-test-run', { jiraKey: null, runId: '20261117-1439' }, [NO_FEATURE]],
    ['defect-verify', { jiraKey: 'BCIN-10936', runId: '20261124T0101Z-claude' }, [NO_FEATURE]],
    ['qa-wdio-fix-jobs', { jiraKey: null, runId: 'BCIN-1-fix', context: { folder: 'BCIN-1-fix' } }, [NO_FEATURE]],
  ])('a task-metric record of %s %j → %j', (skill, facts, expected) => {
    const record = row('task-metric', 'r', { skill, ...facts })
    expect(featuresOf(record)).toEqual(expected)
    expect(rowPredicate({ feature: expected[0] })(record)).toBe(true)
  })
  it('featureKeyOf is the first of a record\'s feature keys, null for none', () => {
    expect(dims.featureKeyOf({ jiraKey: null, runId: 'x', context: { shared_runs: 'qa-test-run/BCIN-9/runs/a;qa-test-run/BCIN-2/runs/b' } })).toBe('BCIN-2')
    expect(dims.featureKeyOf({ jiraKey: null, runId: 'x' })).toBeNull()
  })
})

describe('the pipeline id of a view (SPEC D6)', () => {
  it('the five known views map to their pipeline, whatever the profile files say', () => {
    expect(KNOWN_PIPELINES).toEqual(['customapp', 'grid', 'libraryhome', 'reporteditor', 'subscription'])
    expect(['CustomAppWebTest', 'Grid', 'LibraryHome', 'ReportEditor', 'SubscriptionWebTest'].map((v) => pipelineOfView(v))).toEqual(KNOWN_PIPELINES)
  })
  it('an unknown or missing view is null; the old ReportEditor-or-Afternoon split is gone', () => {
    expect(pipelineOfView('Nightly')).toBeNull()
    expect(pipelineOfView(null)).toBeNull()
    expect(dims.familyOfRef).toBeUndefined()
  })
  it('profile files add views; a profile never remaps a known view', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hs-profiles-'))
    try {
      writeFileSync(join(dir, 'extra.json'), JSON.stringify({ id: 'extra', sources: [{ kind: 'jenkins-view', name: 'ExtraView' }, { kind: 'other', name: 'Skip' }] }))
      writeFileSync(join(dir, 'afternoon.json'), JSON.stringify({ id: 'afternoon', sources: [{ kind: 'jenkins-view', name: 'CustomAppWebTest' }] }))
      writeFileSync(join(dir, 'broken.json'), '{nope')
      const map = loadViewPipelines(dir)
      expect(pipelineOfView('ExtraView', map)).toBe('extra')
      expect(pipelineOfView('Skip', map)).toBeNull()
      expect(pipelineOfView('CustomAppWebTest', map)).toBe('customapp')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  it('the real profiles of skills/automation-review load', () => {
    expect(pipelineOfView('Grid', loadViewPipelines())).toBe('grid')
  })
  it('withViewPipelines stamps facts.pipeline on rows of a profile view, leaving known views and other rows alone', () => {
    const map = new Map([['ExtraView', 'extra']])
    const mk = (view, facts = {}) => ({ id: 'x', lane: 'pipeline-tc', view, facts })
    const out = withViewPipelines([mk('ExtraView'), mk('Grid'), mk('ExtraView', { pipeline: 'own' }), mk(null)], map)
    expect(out.map((r) => r.facts.pipeline)).toEqual(['extra', undefined, 'own', undefined])
  })
})

describe('dimValues, filter and breakdown', () => {
  it('pipeline = facts.pipeline, else the pipeline of the view (legacy afternoon rows land by view); anything else is —', () => {
    expect(dimValues(row('pipeline-tc', 'a', { tc: 'T' }, { view: 'ReportEditor' }), 'pipeline')).toEqual(['reporteditor'])
    expect(dimValues(row('pipeline-tc', 'b', { tc: 'T' }, { view: 'CustomAppWebTest', source: { ref: 'afternoon/2026-11-20/x.json' } }), 'pipeline')).toEqual(['customapp'])
    expect(dimValues(row('task-metric', 'c', { pipeline: 'grid' }, { view: null }), 'pipeline')).toEqual(['grid'])
    expect(dimValues(row('pipeline-tc', 'd', { tc: 'T' }, { view: 'Nightly' }), 'pipeline')).toEqual(['—'])
    expect(dimValues(row('defect', 'e', {}), 'pipeline')).toEqual(['—'])
  })

  it('platform-version = facts.platformVersion on any row, else —; attempt = first or retry on task-metric rows only', () => {
    expect(dimValues(row('pipeline-tc', 'a', { platformVersion: '11.6.1' }), 'platform-version')).toEqual(['11.6.1'])
    expect(dimValues(row('defect', 'b', {}), 'platform-version')).toEqual(['—'])
    expect(dimValues(row('task-metric', 'c', { attempt: 1 }), 'attempt')).toEqual(['first'])
    expect(dimValues(row('task-metric', 'd', { attempt: 3 }), 'attempt')).toEqual(['retry'])
    expect(dimValues(row('pipeline-tc', 'e', { attempt: 3 }), 'attempt')).toEqual(['—'])
  })

  it('the platformVersion and pipeline filters keep matching rows', () => {
    const keep = rowPredicate({ platformVersion: '11.6.1', pipeline: 'grid' })
    expect(keep(row('task-metric', 'a', { platformVersion: '11.6.1', pipeline: 'grid' }))).toBe(true)
    expect(keep(row('task-metric', 'b', { platformVersion: '11.6.2', pipeline: 'grid' }))).toBe(false)
    expect(keep(row('task-metric', 'c', { platformVersion: '11.6.1', pipeline: 'customapp' }))).toBe(false)
  })

  it('a feature filter keeps rows of that feature, including multi-feature defects', () => {
    const keep = rowPredicate({ feature: 'BCIN-2' })
    expect(keep(row('defect', 'd', { featureKeys: ['BCIN-1', 'BCIN-2'] }))).toBe(true)
    expect(keep(row('author-pr', 'e', { key: 'BCIN-1' }))).toBe(false)
    expect(rowPredicate({ feature: NO_FEATURE })(row('escape', 'f', { feature: null }))).toBe(true)
  })

  it('a two-feature defect counts once in the total, once in each feature group', () => {
    const receipts = [{ sourceId: 'jira', status: 'ok' }].map((r) => ({ ...r, startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    const defects = [row('defect', 'BCIN-10', { labels: ['ai-filed'], featureKeys: ['BCIN-1', 'BCIN-2'] }), row('defect', 'BCIN-11', { labels: ['ai-filed'], featureKeys: ['BCIN-1'] })]
    expect(computeOne('defect.count', defects, { receipts, asOf: '2026-11-30' }).count).toBe(2)
  })

  it('a defect on two features is in both feature groups', () => {
    const defects = [
      row('defect', 'BCIN-10', { labels: ['ai-filed'], featureKeys: ['BCIN-1', 'BCIN-2'], resolution: 'Done', mergedPrs: 1 }),
      row('defect', 'BCIN-11', { labels: ['ai-filed'], featureKeys: ['BCIN-1'], resolution: 'Done', mergedPrs: 1 }),
    ]
    const receipts = [{ sourceId: 'jira', status: 'ok' }, { sourceId: 'github', status: 'ok' }].map((r) => ({ ...r, startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    const groups = breakdown('defect.count', defects, { dim: 'feature', receipts, asOf: '2026-11-30' })
    expect(groups.map((g) => [g.key, g.result.count])).toEqual([['BCIN-1', 2], ['BCIN-2', 1]])
  })
})

describe('the `layer` and `rule` dimensions (SPEC-scorecard-areview §4, T21)', () => {
  const ar = (facts) => row('pipeline-tc', `areview:afternoon:2026-11-10:JOB:${facts.tc ?? 'TC1_01'}`, { origin: 'areview', ...facts })

  it.each([
    [{ decidedBy: 'rule', rule: 'R-SERVER-ERR' }, ['rule'], ['R-SERVER-ERR']],
    [{ decidedBy: 'llm', rule: null }, ['llm'], ['—']],
    [{ decidedBy: 'guardrail', rule: null }, ['guardrail'], ['—']],
    [{ decidedBy: 'owner', rule: 'R-CARRY' }, ['owner'], ['R-CARRY']],
    [{ decidedBy: null, rule: null }, ['—'], ['—']],
  ])('an areview call %j → layer %j, rule %j', (facts, layer, rule) => {
    expect(dimValues(ar(facts), 'layer')).toEqual(layer)
    expect(dimValues(ar(facts), 'rule')).toEqual(rule)
  })

  it('a Grok row and other lanes have no layer or rule (—), even when a fact by that name exists', () => {
    expect(dimValues(row('pipeline-tc', 'g', { tc: 'TC1_01', decidedBy: 'rule', rule: 'R-X' }), 'layer')).toEqual(['—'])
    expect(dimValues(row('fix', 'grok:TC1_01', { tc: 'TC1_01' }), 'rule')).toEqual(['—'])
  })
})

describe('Feature delivery dimensions (SPEC-feature-delivery §5): kind and AI tested', () => {
  it('a delivery-feature row gives its kind and yes / no; other rows give —', () => {
    expect(dimValues(row('delivery-feature', '26.12:BCIN-6386', { kind: 'er-story', aiTested: true }), 'kind')).toEqual(['er-story'])
    expect(dimValues(row('delivery-feature', '26.12:BCIN-6386', { kind: 'er-story', aiTested: true }), 'ai-tested')).toEqual(['yes'])
    expect(dimValues(row('delivery-feature', '26.12:BCIN-7001', { kind: 'feature', aiTested: false }), 'ai-tested')).toEqual(['no'])
    expect(dimValues(row('defect', 'BCIN-1', { featureKeys: [] }), 'kind')).toEqual(['—'])
  })
})
