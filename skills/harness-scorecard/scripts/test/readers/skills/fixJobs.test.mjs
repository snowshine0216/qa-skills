import { describe, expect, it } from 'vitest'
import { buildFixJobRows } from '../../../lib/readers/skills/fixJobs.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const READ_AT = '2026-11-14T10:00:00Z'
const CUTOFF = '2026-10-01'

const rec = (kind, rel, data, extra = {}) => ({
  ref: `qa-wdio-fix-jobs/${rel}`, hash: `sha256:${rel.length}`, kind, folder: rel.split('/')[0],
  pathDate: null, mtimeDate: null, folderJob: null, data, ...extra,
})
const plan = ({ cases, approved, approvedAt, declared = [], assertions }) => ({
  version: 'qa-wdio-fix-plan/v1',
  authorization: {
    selected_cases: cases.map((id) => ({ id })),
    declared_changes: declared.map((path) => ({ path, action: 'modify' })),
    ...(assertions ? { assertion_changes: assertions.map((path) => ({ path })) } : {}),
  },
  approval: approved === undefined ? {} : { approved, ...(approvedAt ? { approved_at: approvedAt } : {}) },
})
const event = (kind, taskKey, now, extra = {}) => ({ kind, taskKey, now, actor: 'cursor-agent', owner: 'qa-wdio-fix-jobs', ...extra })
const KEY = 'LibraryWeb_Report_Sort:TC85322:20261027'
const start = (key = KEY, now = '2026-10-27T11:28:21+08:00') =>
  rec('event', `Sort-20261027/events/task-start-${now}.json`, event('task-start', key, now, { obligation: { job: 'LibraryWeb_Report_Sort', failedTc: 'TC85322' } }))
const planRec = (opts, folder = 'Sort-20261027') => rec('plan', `${folder}/work/fix_plan.json`, plan({ cases: ['TC85322'], ...opts }), { pathDate: '2026-10-27' })
const candidate = rec('event', 'Sort-20261027/events/candidate.json', event('candidate', KEY, '2026-10-27T13:00:00+08:00'))
const prLink = (number, now) => rec('event', `Sort-20261027/events/pr-link-${number}.json`, event('pr-link', KEY, now, { repository: 'mstr-kiai/web-dossier', number, relation: 'delivers' }))

const build = (records) => buildFixJobRows(records, { readAt: READ_AT, cutoff: CUTOFF })
const only = (records) => {
  const { rows } = build(records)
  expect(rows).toHaveLength(1)
  return rows[0]
}

describe('buildFixJobRows: step ladder', () => {
  it.each([
    ['task-start only → handed', [start()], 'handed'],
    ['plan written, not approved → planned', [start(), planRec({ approved: false })], 'planned'],
    ['approved plan → approved', [start(), planRec({ approved: true, approvedAt: '2026-10-27T15:00:00+08:00' })], 'approved'],
    ['candidate produced → implemented', [start(), planRec({ approved: true }), candidate], 'implemented'],
    ['task-end candidate-produced → implemented', [start(), rec('event', 'Sort-20261027/events/task-end.json', event('task-end', KEY, '2026-10-27T14:00:00+08:00', { disposition: 'candidate-produced' }))], 'implemented'],
    ['pr-link → pr', [start(), planRec({ approved: true }), candidate, prLink(25300, '2026-10-27T14:40:39+08:00')], 'pr'],
  ])('%s', (_name, records, step) => {
    expect(only(records).facts.step).toBe(step)
  })
})

describe('buildFixJobRows: approval, PRs, disposition', () => {
  it.each([
    ['approved plan → true', [planRec({ approved: true })], true],
    ['unapproved plan → false', [planRec({ approved: false })], false],
    ['no plan → null', [start()], null],
    ['plan without an approval flag → null', [planRec({})], null],
  ])('%s', (_name, records, approved) => {
    expect(only(records).facts.approved).toBe(approved)
  })

  it('pr is the latest PR; prs lists every PR once; attempts are distinct task and PR dates', () => {
    const row = only([start(), prLink(25300, '2026-10-27T14:40:39+08:00'), prLink(25300, '2026-10-27T15:00:00+08:00'), prLink(25310, '2026-10-29T09:00:00+08:00')])
    expect(row.facts.pr).toBe('mstr-kiai/web-dossier#25310')
    expect(row.facts.prs).toEqual(['mstr-kiai/web-dossier#25300', 'mstr-kiai/web-dossier#25310'])
    expect(row.facts.attempts).toEqual(['2026-10-27', '2026-10-29'])
  })

  it('pr is null without a pr-link; disposition is the latest task-end', () => {
    const end = (disposition, now) => rec('event', `Sort-20261027/events/end-${disposition}.json`, event('task-end', KEY, now, { disposition }))
    const row = only([start(), end('no-code', '2026-10-27T11:31:33+08:00'), end('no-pr', '2026-10-28T09:00:00+08:00')])
    expect(row.facts.pr).toBeNull()
    expect(row.facts.prs).toEqual([])
    expect(row.facts.disposition).toBe('no-pr')
  })

  // settle/fixPrs.mjs joins a PR whose ai-qa block carries this digest, exactly (owner, 2026-11-30).
  it('planDigests: the approved plan authorization_digest of each plan, once each; [] when unapproved or absent', () => {
    const D = `sha256:${'d'.repeat(64)}`
    const approved = rec('plan', 'Sort-20261027/work/fix_plan.json', { ...plan({ cases: ['TC85322'], approved: true, approvedAt: '2026-10-27T12:00:00+08:00' }), approval: { approved: true, approved_at: '2026-10-27T12:00:00+08:00', authorization_digest: D } }, { pathDate: '2026-10-27' })
    expect(only([start(), approved]).facts.planDigests).toEqual([D])
    const unapproved = rec('plan', 'Sort-20261027/work/fix_plan.json', { ...plan({ cases: ['TC85322'], approved: false }), approval: { approved: false, authorization_digest: D } }, { pathDate: '2026-10-27' })
    expect(only([start(), unapproved]).facts.planDigests).toEqual([])
    expect(only([start()]).facts.planDigests).toEqual([])
  })

  // T13c: settle/fixPrs.mjs matches an unrecorded PR by the run's spec files.
  it('specPaths: the plan\'s spec_paths and declared spec files, once each; [] without a plan', () => {
    const withSpecs = (data) => ({ ...data, authorization: { ...data.authorization, spec_paths: ['tests/wdio/specs/sort.spec.js', 7] } })
    const planned = rec('plan', 'Sort-20261027/work/fix_plan.json', withSpecs(plan({ cases: ['TC85322'], declared: ['tests/wdio/specs/sort.spec.js', 'tests/wdio/specs/b.spec.ts', 'tests/wdio/pageObjects/Grid.js'] })), { pathDate: '2026-10-27' })
    expect(only([start(), planned]).facts.specPaths).toEqual(['tests/wdio/specs/b.spec.ts', 'tests/wdio/specs/sort.spec.js'])
    expect(only([start()]).facts.specPaths).toEqual([])
  })
})

// SPEC-verify-areview-cost §4.2: a fix run that stops because the failure is product is a bounce. The
// only product disposition qa-wdio-fix-jobs records is the plan's diagnosis (real run
// LibraryWeb_Report_Sort-20261023: decision "no change — product hold", diagnosis.classification "product").
describe('buildFixJobRows: a product diagnosis is a bounce', () => {
  const productPlan = (classification, folder = 'Sort-20261028') => rec('plan', `${folder}/work/fix_plan.json`, {
    ...plan({ cases: ['TC85322'], approved: false }), decision: 'no change — product hold', diagnosis: { classification, confidence: 'high' },
  }, { pathDate: '2026-10-28' })

  it('diagnosis.classification "product" → bounced, dated by the plan', () => {
    expect(only([start(), productPlan('product')]).facts).toMatchObject({ bounced: true, bouncedAt: '2026-10-28' })
    expect(only([start(), productPlan(' Product ')]).facts).toMatchObject({ bounced: true, bouncedAt: '2026-10-28' })
  })

  it('any other diagnosis, or none, is not a bounce', () => {
    expect(only([start(), productPlan('oracle/script')]).facts).toMatchObject({ bounced: false, bouncedAt: null })
    expect(only([start(), productPlan('real wait/auth: product build suspected')]).facts).toMatchObject({ bounced: false, bouncedAt: null })
    expect(only([start(), planRec({ approved: true })]).facts).toMatchObject({ bounced: false, bouncedAt: null })
    expect(only([start()]).facts).toMatchObject({ bounced: false, bouncedAt: null })
  })
})

describe('buildFixJobRows: risky flags with approval state', () => {
  const scan = (folder, findings) => rec('scan', `${folder}/work/safety-scan.json`, { ok: true, safetyScan: { kind: 'safety-scan', flags: [...new Set(findings.map((f) => f.flag))] }, findings })
  const table = (folder, paths) => rec('assertion-table', `${folder}/work/assertion_changes.json`, { assertion_changes_requiring_approval: paths.map((path, i) => ({ id: `A${i + 1}`, path })) })

  it('true when listed in the approved plan, false when not, null when the change has no path evidence', () => {
    const row = only([
      start(), candidate,
      planRec({ approved: true, declared: ['po/Grid.js', 'spec/sort.spec.js'] }),
      table('Sort-20261027', ['spec/sort.spec.js']),
      scan('Sort-20261027', [
        { flag: 'assertion_loosened', path: 'spec/sort.spec.js' },
        { flag: 'wait_or_sleep_added', path: 'po/Grid.js' },
        { flag: 'timeout_increased', path: 'po/Other.js' },
      ]),
      rec('event', 'Sort-20261027/events/safety-scan.json', event('safety-scan', KEY, '2026-10-27T13:10:00+08:00', { flags: ['retry_added'] })),
    ])
    expect(row.facts.risky).toEqual([
      { flag: 'assertion_loosened', approved: true },
      { flag: 'retry_added', approved: null },
      { flag: 'timeout_increased', approved: false },
      { flag: 'wait_or_sleep_added', approved: true },
    ])
  })

  it('an assertion change needs the assertion table, not only a declared file', () => {
    const row = only([start(), planRec({ approved: true, declared: ['spec/sort.spec.js'] }), scan('Sort-20261027', [{ flag: 'assertion_removed', path: 'spec/sort.spec.js' }])])
    expect(row.facts.risky).toEqual([{ flag: 'assertion_removed', approved: false }])
  })

  it('a scan file shaped like an event counts as that task\'s event; its flags stay with its own TC', () => {
    const scanEvent = rec('scan', 'Sort-20261027/events/safety-scan-1.json', event('safety-scan', KEY, '2026-10-27T13:10:00+08:00', { flags: ['retry_added'] }))
    const other = rec('event', 'Sort-20261027/events/other.json', event('task-start', 'LibraryWeb_Report_Sort:TC1:20261027', '2026-10-27T10:00:00+08:00'))
    const { rows } = build([start(), scanEvent, other])
    expect(rows.map((r) => [r.facts.tc, r.facts.step, r.facts.risky])).toEqual([
      ['TC1', 'handed', []],
      ['TC85322', 'implemented', [{ flag: 'retry_added', approved: null }]],
    ])
  })

  it('false when the plan was not approved; null when there is no plan; "none" is not a flag', () => {
    const unapproved = only([start(), planRec({ approved: false, declared: ['po/Grid.js'] }), scan('Sort-20261027', [{ flag: 'wait_or_sleep_added', path: 'po/Grid.js' }])])
    expect(unapproved.facts.risky).toEqual([{ flag: 'wait_or_sleep_added', approved: false }])
    const noPlan = only([start(), scan('Sort-20261027', [{ flag: 'wait_or_sleep_added', path: 'po/Grid.js' }])])
    expect(noPlan.facts.risky).toEqual([{ flag: 'wait_or_sleep_added', approved: null }])
    const none = only([start(), rec('event', 'Sort-20261027/events/scan.json', event('safety-scan', KEY, '2026-10-27T13:10:00+08:00', { flags: 'none' }))])
    expect(none.facts.risky).toEqual([])
  })
})

describe('buildFixJobRows: Fix Bot signal, model, task keys', () => {
  it('fixBotSignal from an approval_source naming the Fix Bot', () => {
    const source = rec('approval-source', 'Sort-20261027/work/approval_source.txt', 'Fix Bot widget t49s404 (2026-10-27): approve Sort A1')
    expect(only([start(), source]).facts.fixBotSignal).toBe(true)
    const review = rec('approval-source', 'Sort-20261027/work/approval_source.txt', 'approval_source: Review Bot relay of owner approval')
    expect(only([start(), review]).facts.fixBotSignal).toBe(false)
  })

  it('fixBotSignal from the qa-automation-fix-bot actor; dash task keys resolve through the task-start obligation', () => {
    const key = 'LibraryHomePage_WDIO-72-TC23913'
    const records = [
      rec('event', 'pack/work/events/task-start.json', event('task-start', key, '2026-11-05T13:39:45+08:00', { actor: 'qa-automation-fix-bot', obligation: { kind: 'wdio-job-failure', failedTcs: ['TC23913'] } })),
      rec('event', 'pack/work/events/session.json', event('session', key, '2026-11-05T13:42:29+08:00', { actor: 'qa-automation-fix-bot' })),
    ]
    const row = only(records)
    expect(row.facts).toMatchObject({ tc: 'TC23913', fixBotSignal: true, job: 'LibraryHomePage_WDIO', actors: ['qa-automation-fix-bot'] })
  })

  it('job prefers the events over a plan\'s folder-derived job', () => {
    const later = rec('plan', 'Sort-20261027/work/fix_plan.json', plan({ cases: ['TC85322'], approved: true, approvedAt: '2026-10-28T10:00:00+08:00' }), { folderJob: 'Sort_Folder' })
    expect(only([start(), later]).job).toBe('LibraryWeb_Report_Sort')
    expect(only([later]).job).toBe('Sort_Folder')
  })

  it('model comes from a routing receipt in the same run folder', () => {
    const receipt = rec('routing', 'Sort-20261027/model-routing-receipt.json', { status: 'verified', observed: { coordinator: { turns: [{ model: 'gpt-6.1-sol' }] } } })
    expect(only([start(), receipt]).model).toBe('gpt-6.1-sol')
    expect(only([start()]).model).toBeNull()
  })

  it('an event with neither task key nor obligation TC is quarantined', () => {
    const { rows, quarantine } = build([rec('event', 'x/events/odd.json', { kind: 'session', now: '2026-10-27T10:00:00Z', taskKey: 'no-tc-here' })])
    expect(rows).toEqual([])
    expect(quarantine).toEqual([{ ref: 'qa-wdio-fix-jobs/x/events/odd.json', reason: 'EVENT_WITHOUT_TC', detail: 'no-tc-here' }])
  })

  it('a plan in an unknown shape is quarantined', () => {
    const { quarantine } = build([rec('plan', 'x/work/fix_plan.json', { version: 'other/v9' })])
    expect(quarantine.map((q) => q.reason)).toEqual(['UNKNOWN_PLAN_SHAPE'])
  })
})

describe('buildFixJobRows: cutoff, episodes, row contract', () => {
  it('skips evidence dated before the cutoff and counts the runs', () => {
    const old = rec('plan', 'ReportEditor_old/work/fix_plan.json', plan({ cases: ['TC97485_20'], approved: true, approvedAt: '2026-09-23T10:00:00+08:00' }))
    const { rows, notes } = build([old, start()])
    expect(rows.map((r) => r.facts.tc)).toEqual(['TC85322'])
    expect(notes.beforeCutoff).toEqual({ runs: 1, items: 1 })
  })

  it('splits a TC into episodes after a 15-day gap and ids them by episode start', () => {
    const { rows } = build([start(), start('LibraryWeb_Report_Sort:TC85322:20261111', '2026-11-11T10:00:00+08:00')])
    expect(rows.map((r) => r.id)).toEqual(['fix:fixjobs:TC85322:2026-10-27', 'fix:fixjobs:TC85322:2026-11-11'])
  })

  it('every row passes validateRow and carries the source and dimensions', () => {
    const { rows } = build([start(), planRec({ approved: true }), candidate, prLink(25300, '2026-10-27T14:40:39+08:00')])
    rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(rows[0]).toMatchObject({
      lane: 'fix', date: '2026-10-27', project: null, view: null, job: 'LibraryWeb_Report_Sort', model: null,
      facts: { origin: 'fixjobs', tc: 'TC85322', outcome: 'open' },
      source: { kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/Sort-20261027/events/pr-link-25300.json', readAt: READ_AT },
    })
  })
})
