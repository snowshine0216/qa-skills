// linkRecords (SPEC-records-only, T40): run units are linked to the task-metric records of their runs, and take
// their model from the records. These are the unit links the session join used to make, re-fixtured to records.
import { describe, expect, it } from 'vitest'
import { linkRecords } from '../../../lib/collector/settle/usage.mjs'

const READ_AT = '2026-11-16T02:00:00.000Z'
const deepFreeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(deepFreeze)
  return value
}
// A task-metric row as readers/taskmetrics/rows.mjs writes it; ref is the record's path under output/.
const rec = (skill, ref, { type = 'run', runId = 'r', jiraKey = null, model = 'claude-opus-5-5', costUsd = 1, attemptModels = [model], context = {} } = {}) => ({
  id: `task-metric:${skill}:${ref}`, lane: 'task-metric', date: '2026-11-15', project: null, view: null, job: null, model,
  facts: {
    skill, taskType: type, runId, jiraKey, costUsd, context,
    attempts: attemptModels.map((m, i) => ({ n: i + 1, kind: 'session', outcome: 'ok', model: m, elapsed_seconds: 1, llm_cost_usd: costUsd === null ? null : costUsd / attemptModels.length })),
  },
  source: { kind: 'taskmetrics', ref, hash: null, readAt: READ_AT },
})
const fixRec = (folder, opts) => rec('qa-wdio-fix-jobs', `qa-wdio-fix-jobs/${folder}/metrics/wdio_fix_${folder}.json`, { type: 'wdio_fix_run', runId: folder, ...opts })
const shared = (skill, ownRun, runs, opts) => rec(skill, `${ownRun}/metrics/shared_session_${runs.length}.json`, { type: 'shared_session', ...opts, context: { shared_runs: runs.join(';') } })
const row = (id, lane, kind, ref, { model = null, facts = {} } = {}) => ({
  id, lane, date: '2026-11-15', project: null, view: null, job: null, model, facts, source: { kind, ref, hash: null, readAt: READ_AT },
})
const fix = (tc, folder, opts) => row(`fix:direct:${tc}:2026-11-15`, 'fix', 'fixjobs-run', `qa-wdio-fix-jobs/${folder}/events/${tc}-task-end.json`, { ...opts, facts: { fixJobsRefs: [`qa-wdio-fix-jobs/${folder}/events/${tc}-task-end.json`], ...opts?.facts } })
const author = (run, facts = {}) => row(`author-pr:BCIN-1:${run}`, 'author-pr', 'author-run', `qa-wdio-author/BCIN-1/runs/${run}/task.json`, { facts: { key: 'BCIN-1', ...facts } })
const plan = (n) => row(`plan-scenario:BCIN-2:${n}`, 'plan-scenario', 'qa-test-plan', 'qa-test-plan/BCIN-2/test-plan.md')
const finding = (n, kind = 'qa-test-run') => row(`run-finding:BCIN-3:${n}`, 'run-finding', kind, 'qa-test-run/BCIN-3/runs/r1/test-results.md')
const verify = (key) => row(`verify:${key}`, 'verify', 'jira-issue', `jira:${key}`, { facts: { label: 'pass' } })
const settle = (rows) => {
  const out = linkRecords(deepFreeze(rows))
  return { out, byId: Object.fromEntries(out.map((r) => [r.id, r])) }
}

describe('linkRecords: which units a record links (by its run folder, run id, key and PR)', () => {
  it('one record of a fix folder → the fix row links it, with the record model', () => {
    const r = fixRec('A', { costUsd: 1.5 })
    const { byId } = settle([r, fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({
      model: 'claude-opus-5-5', facts: { records: { ids: [r.id] }, modelSource: 'record' },
    })
  })

  it('a shared-session record over two fix folders links the rows of both', () => {
    const s = shared('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/A', ['qa-wdio-fix-jobs/A', 'qa-wdio-fix-jobs/B'])
    const { byId } = settle([s, fix('TC1', 'A'), fix('TC2', 'B')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.records).toEqual({ ids: [s.id] })
    expect(byId['fix:direct:TC2:2026-11-15'].facts.records).toEqual({ ids: [s.id] })
  })

  it('one plan round record links every scenario of its plan folder', () => {
    const r = rec('qa-test-plan', 'qa-test-plan/BCIN-2/metrics/plan_round_BCIN-2_r1.json', { type: 'plan_round', runId: 'BCIN-2', jiraKey: 'BCIN-2', costUsd: 4 })
    const { byId } = settle([r, plan(1), plan(2)])
    expect(byId['plan-scenario:BCIN-2:1'].facts.records).toEqual({ ids: [r.id] })
    expect(byId['plan-scenario:BCIN-2:2'].facts.records).toEqual({ ids: [r.id] })
  })

  it('a record links only the units under its own run folders: a fix record never links an author row', () => {
    const r = fixRec('A')
    const { byId } = settle([r, fix('TC1', 'A'), author('r1')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.records.ids).toEqual([r.id])
    expect(byId['author-pr:BCIN-1:r1'].facts.records).toBeUndefined()
  })

  it('no unit under the record folder → nothing is linked (folder A never links folder AB)', () => {
    const { byId } = settle([fixRec('A'), fix('TC1', 'AB')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.records).toBeUndefined()
  })

  it('an author run record links the author-pr row of its run folder', () => {
    const r = rec('qa-wdio-author', 'qa-wdio-author/BCIN-1/runs/r1/metrics/wdio_author_r1.json', { type: 'wdio_author_run', runId: 'r1', jiraKey: 'BCIN-1' })
    const { byId } = settle([r, author('r1'), author('r2')])
    expect(byId['author-pr:BCIN-1:r1'].facts.records.ids).toEqual([r.id])
    expect(byId['author-pr:BCIN-1:r2'].facts.records).toBeUndefined()
  })

  it('an author record links, by its PR and key, a PR row no author run folder holds', () => {
    const r = rec('qa-wdio-author', 'qa-wdio-author/BCIN-1/runs/r1/metrics/wdio_author_r1.json', { type: 'wdio_author_run', runId: 'r1', jiraKey: 'BCIN-1', context: { pr_number: 25667 } })
    const pr = row('author-pr:mstr-kiai/web-dossier#25667', 'author-pr', 'github-pr', 'github:mstr-kiai/web-dossier#25667', { facts: { key: 'BCIN-1', pr: 25667 } })
    const otherKey = row('author-pr:mstr-kiai/web-dossier#9', 'author-pr', 'github-pr', 'github:x', { facts: { key: 'BCIN-9', pr: 25667 } })
    const { byId } = settle([r, pr, otherKey])
    expect(byId[pr.id].facts.records.ids).toEqual([r.id])
    expect(byId[otherKey.id].facts.records).toBeUndefined()
  })
})

describe('linkRecords: which run rows can link', () => {
  it('a fix row links through facts.fixJobsRefs even when its source is the Fix Bot', () => {
    const grokFix = row('fix:grok:TC9:2026-11-15', 'fix', 'grok-fix-artifacts', '20261115-afternoon/fix/TC9.json', { facts: { fixJobsRefs: ['qa-wdio-fix-jobs/A/events/TC9.json'] } })
    const r = fixRec('A')
    const { byId } = settle([r, grokFix])
    expect(byId['fix:grok:TC9:2026-11-15'].facts.records.ids).toEqual([r.id])
  })

  it('a defect-verify record links the verify row of its defect key, matched exactly (owner 2026-11-17)', () => {
    const r = rec('defect-verify', 'defect-verify/BCIN-152/20261117T0200Z-claude/metrics/BCIN-152.json', { type: 'defect_verification', jiraKey: 'BCIN-152' })
    const { byId } = settle([r, verify('BCIN-152'), verify('BCIN-15')])
    expect(byId['verify:BCIN-152'].facts.records).toEqual({ ids: [r.id] })
    expect(byId['verify:BCIN-15'].facts.records).toBeUndefined()
  })

  it('a defect-verify shared-session record links the verify row of every defect folder it names', () => {
    const s = shared('defect-verify', 'defect-verify/BCIN-1/20261118T0604Z-claude', ['defect-verify/BCIN-1/20261118T0604Z-claude', 'defect-verify/BCIN-2/20261118T0604Z-claude'])
    const { byId } = settle([s, verify('BCIN-1'), verify('BCIN-2'), verify('BCIN-10')])
    expect(byId['verify:BCIN-1'].facts.records.ids).toEqual([s.id])
    expect(byId['verify:BCIN-2'].facts.records.ids).toEqual([s.id])
    expect(byId['verify:BCIN-10'].facts.records).toBeUndefined()
  })

  // Review finding 2: a verify_batch record (defect-verify batchRecord.mjs) lists its runs in context.batch_runs as
  // `KEY/run`, relative to output/defect-verify; every defect it names is linked, not only the first run's.
  it('a defect-verify batch record links the verify row of every defect in its batch_runs', () => {
    const batch = rec('defect-verify', 'defect-verify/BCIN-1/run-a/metrics/verify_batch_s1.json', {
      type: 'verify_batch', model: null, costUsd: null, context: { batch_runs: 'BCIN-1/run-a;BCIN-2/run-b', batch_size: 2 },
    })
    const { byId } = settle([batch, verify('BCIN-1'), verify('BCIN-2'), verify('BCIN-20')])
    expect(byId['verify:BCIN-1'].facts.records.ids).toEqual([batch.id])
    expect(byId['verify:BCIN-2'].facts.records.ids).toEqual([batch.id])
    expect(byId['verify:BCIN-20'].facts.records).toBeUndefined()
  })

  it('a run row (kind run) is never a unit: the record links the findings only', () => {
    const runRow = row('run-finding:BCIN-3:r1:run', 'run-finding', 'qa-test-run', 'qa-test-run/BCIN-3/runs/r1/test-results.md', { facts: { kind: 'run' } })
    const r = rec('qa-test-run', 'qa-test-run/BCIN-3/runs/r1/metrics/test_run_r1.json', { type: 'test_run', runId: 'r1', jiraKey: 'BCIN-3' })
    const { byId } = settle([r, finding(1), runRow])
    expect(byId['run-finding:BCIN-3:1'].facts.records.ids).toEqual([r.id])
    expect(byId['run-finding:BCIN-3:r1:run'].facts.records).toBeUndefined()
  })

  it('run findings link only with source kind qa-test-run; other lanes never link', () => {
    const other = row('defect:BCIN-9', 'defect', 'jira-search', 'qa-test-run/BCIN-3/runs/r1/x.md')
    const r = rec('qa-test-run', 'qa-test-run/BCIN-3/runs/r1/metrics/test_run_r1.json', { type: 'test_run', runId: 'r1' })
    const { byId } = settle([r, finding(1), finding(2, 'grok-hand-report'), other])
    expect(byId['run-finding:BCIN-3:1'].facts.records.ids).toEqual([r.id])
    expect(byId['run-finding:BCIN-3:2'].facts.records).toBeUndefined()
    expect(byId['defect:BCIN-9']).toEqual(other)
  })

  it('rows with no record and no model are returned untouched, records too, and inputs are never mutated', () => {
    const lone = fix('TC7', 'Z')
    const r = fixRec('A')
    const { out } = settle([r, fix('TC1', 'A'), lone])
    expect(out.find((x) => x.id === lone.id)).toEqual(lone)
    expect(out.find((x) => x.id === r.id)).toEqual(r)
  })

  it('a run row with a model hint and no record is marked declared (§4.5); other lanes are not', () => {
    const lone = fix('TC7', 'Z', { model: 'gpt-6.1-sol' })
    const other = row('defect:BCIN-9', 'defect', 'jira-search', 'jira:BCIN-9', { model: 'x' })
    const { byId } = settle([lone, other])
    expect(byId[lone.id]).toMatchObject({ model: 'gpt-6.1-sol', facts: { modelSource: 'declared' } })
    expect(byId[lone.id].facts.records).toBeUndefined()
    expect(byId['defect:BCIN-9']).toEqual(other)
  })
})

// Review finding 7: facts.records holds the ids only; nothing read the per-unit cost, so it is no longer copied.
describe('linkRecords: a unit holds its record ids, never a cost', () => {
  it('two records of one folder → both ids, sorted, and no cost on the unit', () => {
    const a = fixRec('A', { costUsd: 1.5 })
    const b = rec('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/A/metrics/wdio_fix_A_second.json', { type: 'wdio_fix_run', runId: 'A', costUsd: 2 })
    const { byId } = settle([a, b, fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.records).toEqual({ ids: [a.id, b.id].sort() })
  })

  it('a record with no known cost is still linked', () => {
    const r = fixRec('A', { costUsd: null })
    const { byId } = settle([r, fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.records).toEqual({ ids: [r.id] })
  })

  it('a row whose records also link another row lists them all', () => {
    const own = fixRec('A')
    const s = shared('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/A', ['qa-wdio-fix-jobs/A', 'qa-wdio-fix-jobs/B'])
    const { byId } = settle([own, s, fix('TC1', 'A'), fix('TC2', 'B')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.records).toEqual({ ids: [own.id, s.id].sort() })
  })
})

describe('linkRecords: the model field (§4.5) from record.model', () => {
  it('records on different models → mixed, with the sorted list in facts', () => {
    const a = fixRec('A', { model: 'claude-sonnet-5-5' })
    const b = rec('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/A/metrics/second.json', { type: 'wdio_fix_run', runId: 'A' })
    const { byId } = settle([a, b, fix('TC1', 'A', { model: 'gpt-6.1-sol' })])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'mixed', facts: { models: ['claude-opus-5-5', 'claude-sonnet-5-5'], modelSource: 'record' } })
  })

  it('the record model beats a declared hint, and beats its own attempts models', () => {
    const r = fixRec('A', { model: 'claude-sonnet-5-5', attemptModels: ['claude-sonnet-5-5', 'claude-opus-5-5'] })
    const { byId } = settle([r, fix('TC1', 'A', { model: 'gpt-6.1-sol' })])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'claude-sonnet-5-5', facts: { modelSource: 'record' } })
  })

  it('a record model of unknown or none falls back to the attempts models', () => {
    const r = fixRec('A', { model: 'unknown', attemptModels: ['gpt-6.2-sol', 'unknown'] })
    const { byId } = settle([r, fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'gpt-6.2-sol', facts: { modelSource: 'record' } })
  })

  it('no record model → keeps the declared model, marked declared', () => {
    const r = fixRec('A', { model: 'none', attemptModels: ['none'] })
    const { byId } = settle([r, fix('TC1', 'A', { model: 'gpt-6.1-sol' })])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'gpt-6.1-sol', facts: { modelSource: 'declared' } })
  })

  it('no record model and no declared model → model stays null with no model source', () => {
    const r = fixRec('A', { model: 'unknown', attemptModels: ['unknown'] })
    const { byId } = settle([r, fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].model).toBeNull()
    expect(byId['fix:direct:TC1:2026-11-15'].facts.modelSource).toBeUndefined()
  })
})

describe('linkRecords: the reader\'s model hint survives a link', () => {
  it('a linked unit keeps the model the reader gave as facts.declaredModel; a unit with no hint gets none', () => {
    const r = fixRec('A', { model: 'claude-sonnet-5' })
    const { byId } = settle([r, fix('TC1', 'A', { model: 'claude-opus-5-5' }), fix('TC2', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'claude-sonnet-5', facts: { modelSource: 'record', declaredModel: 'claude-opus-5-5' } })
    expect(byId['fix:direct:TC2:2026-11-15'].facts).not.toHaveProperty('declaredModel')
  })
})

describe('linkRecords: rows it never links', () => {
  it('automation-review records link no pipeline-tc or areview fix row (their cost is read from the records by taskCost)', () => {
    const r = rec('automation-review', 'automation-review/afternoon/2026-11-20/metrics/wdio-jenkins_J_TC1.json', { type: 'failure_triage', runId: 'afternoon:2026-11-20' })
    const tc = row('pipeline-tc:areview:afternoon:2026-11-20:J:TC1', 'pipeline-tc', 'areview-case', 'output/automation-review/afternoon/2026-11-20/cases/TC1.json#c1', { facts: { origin: 'areview', tc: 'TC1', runId: 'afternoon:2026-11-20' } })
    const FIX_DIR = 'automation-review/afternoon/2026-11-20/handoff/fix/afternoon_2026-11-20_wdio-jenkins_J_TC1'
    const areviewFix = row('fix:areview:TC1:2026-11-20', 'fix', 'areview-fix', FIX_DIR, { facts: { origin: 'areview', tc: 'TC1', fixJobsRefs: [FIX_DIR] } })
    const { byId } = settle([r, tc, areviewFix])
    expect(byId[tc.id]).toEqual(tc)
    expect(byId[areviewFix.id]).toEqual(areviewFix)
  })

  it('a retired Grok row is never linked', () => {
    const grokTc = row('pipeline-tc:2026-11-17:A', 'pipeline-tc', 'grok-summary-json', '20261117-afternoon/summary.json', { facts: { tc: 'A' } })
    const { byId } = settle([fixRec('A'), grokTc])
    expect(byId[grokTc.id]).toEqual(grokTc)
  })

  it('a session-usage row passes through untouched: no attribution is computed from it, and it pays for nothing', () => {
    const session = row('session-usage:claude:s1', 'session-usage', 'usage-claude', 'harness-scorecard/cache/usage/claude-s1.json', {
      model: 'claude-opus-5-5', facts: { status: 'reported', costUsd: 2, primaryModel: 'claude-opus-5-5', runs: [{ skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/A' }] },
    })
    const { byId } = settle([session, fix('TC1', 'A')])
    expect(byId[session.id]).toEqual(session)
    expect(byId['fix:direct:TC1:2026-11-15']).toEqual(fix('TC1', 'A'))
  })
})
