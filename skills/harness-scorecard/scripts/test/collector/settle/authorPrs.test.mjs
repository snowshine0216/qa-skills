// Settle: author PRs → features (SPEC-unit-details §2.5). Pure. The fixture mirrors the owner's real
// list of 2026-11-18: 25557 → BCIN-1140, 25444 → BCIN-10482, 25357 → BCIN-9416, 25313 → BCIN-152
// (after its record-pr backfill; it names BCIN-9416 by mistake), 25162 → BCED-7586.
import { describe, expect, it } from 'vitest'
import { linkAuthorPrs } from '../../../lib/collector/settle/authorPrs.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const WD = 'mstr-kiai/web-dossier'
const READ_AT = '2026-11-18T08:00:00.000Z'
const source = { kind: 'author-run', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const run = (key, runId, date, facts = {}) => ({
  id: `author-pr:${key}:${runId}`, lane: 'author-pr', date, project: key.split('-')[0], view: null, job: null, model: null, source,
  facts: { key, runId, repo: null, pr: null, prNumber: null, prStatus: 'pending', runStatus: 'blocked', merged: null, firstCiGreen: null, authorStage: 'pending', specPaths: [], contractApproved: false, contract: [], ...facts },
})
const recorded = (key, runId, date, n, facts = {}) => ({ ...run(key, runId, date, { repo: WD, pr: `${WD}#${n}`, prNumber: n, prStatus: 'completed', authorStage: 'completed', ...facts }), id: `author-pr:${WD}#${n}` })
const pr = (n, createdAt, extra = {}) => ({ repo: WD, number: n, state: 'MERGED', createdAt: `${createdAt}T01:00:00Z`, mergedAt: `${createdAt}T05:00:00Z`, headRefName: `branch-${n}`, firstCiGreen: true, keys: [], tcs: [], files: [], ...extra })
const prMap = (...prs) => new Map(prs.map((p) => [`${p.repo}#${p.number}`, p]))
const plan = (key) => ({ id: `plan-scenario:${key}:plan`, lane: 'plan-scenario', date: '2026-10-20', project: 'BCIN', view: null, job: null, model: null, source, facts: { kind: 'plan', key, folder: key } })

const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_filterTransitions.spec.js'
const PRS = prMap(
  pr(25162, '2026-10-17', { keys: ['BCED-7586'], headRefName: 'qa/BCED-7586-search-shortcuts' }),
  pr(25313, '2026-10-27', { keys: ['BCIN-9416', 'BCIN-9446', 'QAC-569'], headRefName: 'codex/bcin-9416-integration', files: [SPEC] }),
  pr(25357, '2026-10-30', { keys: ['BCIN-9416', 'QAC-569'], tcs: ['BCIN-9416_01'], files: [SPEC] }),
  pr(25373, '2026-10-31', { keys: ['BCIN-9416'], files: [SPEC] }),
  pr(25444, '2026-11-07', { keys: ['BCIN-10482', 'BCIN-10664', 'QAC-569'] }),
  pr(25465, '2026-11-10', { keys: ['BCIN-10482'] }),
  pr(25557, '2026-11-15', { keys: ['BCIN-1140'], firstCiGreen: false }),
  pr(25041, '2026-10-08', { keys: ['QAC-569'] }),
)
const RUNS = [
  run('BCED-7586', 'r62d4', '2026-10-17'),
  run('BCED-7586', 'r7f6d', '2026-10-17', { runStatus: 'in_progress' }),
  run('BCIN-1140', 'rdaae', '2026-11-14', { runStatus: 'in_progress' }),
  recorded('BCIN-1140', 'raa87', '2026-11-14', 25557, { runStatus: 'failed' }),
  run('BCIN-152', 'r9768', '2026-10-21'),
  run('BCIN-9416', 'r3dcf', '2026-10-27'),
  run('BCIN-9416', 'r4008', '2026-10-28', { repo: WD, runStatus: 'failed', authorStage: 'completed', specPaths: [SPEC] }),
]
const ROWS = [...RUNS, plan('BCIN-10482'), plan('BCIN-1140'), plan('BCIN-9416'), plan('BCIN-152')]
const authorUnits = (rows) => rows.filter((r) => r.lane === 'author-pr')
const prOf = (rows) => Object.fromEntries(authorUnits(rows).map((r) => [r.id.slice('author-pr:'.length), [r.facts.key, r.facts.prJoinedBy ?? null]]))

describe('linkAuthorPrs on the owner’s real list (before the record-pr backfill)', () => {
  const out = linkAuthorPrs(ROWS, PRS, READ_AT)
  it('joins 25557 by the run’s record, 25357 by spec files, and makes 25444, 25313 and 25162 no-run PR rows; runs with no PR keep their own row', () => {
    expect(prOf(out)).toEqual({
      'BCED-7586:r62d4': ['BCED-7586', null],
      'BCED-7586:r7f6d': ['BCED-7586', null],
      'BCIN-1140:rdaae': ['BCIN-1140', null],
      [`${WD}#25557`]: ['BCIN-1140', 'run'],
      'BCIN-152:r9768': ['BCIN-152', null],
      'BCIN-9416:r3dcf': ['BCIN-9416', null],
      [`${WD}#25357`]: ['BCIN-9416', 'spec-files'],
      [`${WD}#25162`]: ['BCED-7586', 'feature-key'],
      [`${WD}#25313`]: ['BCIN-9416', 'feature-key'],
      [`${WD}#25444`]: ['BCIN-10482', 'feature-key'],
    })
  })
  it('follow-up PRs naming a feature that already has its PR (25373, 25465) and unrelated PRs are not units', () => {
    expect(Object.keys(prOf(out)).filter((id) => /#(25373|25465|25041)$/.test(id))).toEqual([])
  })
  it('a no-run PR row carries the PR state, has no run, and is a valid ledger row', () => {
    const row = out.find((r) => r.id === `author-pr:${WD}#25444`)
    expect(row).toMatchObject({
      lane: 'author-pr', date: '2026-11-07', project: 'BCIN',
      facts: { key: 'BCIN-10482', runId: null, repo: WD, pr: 25444, prNumber: 25444, merged: true, mergedAt: '2026-11-07', firstCiGreen: true, noRun: true, contract: [] },
      source: { kind: 'github-pr', ref: `pr:${WD}#25444`, hash: null, readAt: READ_AT },
    })
    expect(validateRow(row).ok).toBe(true)
  })
  it('a joined run row takes the PR id and state', () => {
    expect(out.find((r) => r.id === `author-pr:${WD}#25357`).facts).toMatchObject({ runId: 'r4008', pr: 25357, merged: true, mergedAt: '2026-10-30', firstCiGreen: true })
  })
})

describe('linkAuthorPrs after the record-pr backfill', () => {
  const backfilled = [
    ...RUNS.filter((r) => !['BCIN-152:r9768', 'BCED-7586:r7f6d', 'BCIN-9416:r4008'].includes(r.id.slice('author-pr:'.length))),
    recorded('BCIN-152', 'r9768', '2026-10-21', 25313, { runStatus: 'blocked', authorStage: 'pending' }),
    recorded('BCED-7586', 'r7f6d', '2026-10-17', 25162, { runStatus: 'in_progress', authorStage: 'pending' }),
    recorded('BCIN-9416', 'r4008', '2026-10-28', 25357, { runStatus: 'failed', specPaths: [SPEC] }),
  ]
  it('every one of the five PRs joins the feature the owner named, by the run’s record or (25444) as a no-run PR', () => {
    const units = prOf(linkAuthorPrs([...backfilled, plan('BCIN-10482'), plan('BCIN-9416')], PRS, READ_AT))
    expect(Object.fromEntries(Object.entries(units).filter(([id]) => id.startsWith(WD)))).toEqual({
      [`${WD}#25557`]: ['BCIN-1140', 'run'], [`${WD}#25313`]: ['BCIN-152', 'run'], [`${WD}#25162`]: ['BCED-7586', 'run'],
      [`${WD}#25357`]: ['BCIN-9416', 'run'], [`${WD}#25444`]: ['BCIN-10482', 'feature-key'],
    })
  })
})

// SPEC-unit-details §2.6 (owner 2026-11-18): a contract TC is authored when a merged PR of its
// feature changed the TC's spec file; the row's own PR is named first.
describe('linkAuthorPrs: contract coverage from the merged PRs’ files', () => {
  const tc = (id, specPath) => ({ tc: id, purpose: `purpose ${id}`, specPath })
  const OTHER = 'tests/wdio/specs/other.spec.js'
  const contracted = recorded('BCIN-9416', 'r4008', '2026-10-28', 25357, { contractApproved: true, contract: [tc('BCIN-9416_01', SPEC), tc('BCIN-9416_02', OTHER), tc('BCIN-9416_03', null)] })
  const prs = prMap(
    pr(25357, '2026-10-30', { keys: ['BCIN-9416'], files: [SPEC] }),
    pr(25313, '2026-10-27', { keys: ['BCIN-9416'], files: [SPEC, OTHER] }),
    pr(25400, '2026-11-01', { keys: ['BCIN-9416'], files: [OTHER], state: 'OPEN', mergedAt: null }),
  )
  const contractOf = (rows) => rows.find((r) => r.id === `author-pr:${WD}#25357`).facts.contract
  it('covered by the row’s own PR first, else by another merged PR of the feature; an open PR or no spec path covers nothing', () => {
    expect(contractOf(linkAuthorPrs([contracted, plan('BCIN-9416')], prs, READ_AT))).toEqual([
      { ...tc('BCIN-9416_01', SPEC), covered: true, coveredBy: `${WD}#25357` },
      { ...tc('BCIN-9416_02', OTHER), covered: true, coveredBy: `${WD}#25313` },
      { ...tc('BCIN-9416_03', null), covered: false, coveredBy: null },
    ])
  })
  // Test review 2026-11-18 (M1): a PR whose file list could not be read leaves the TC pending.
  it('a TC no read PR covers, while a merged PR of the feature has unread files, is pending (covered null)', () => {
    const out = contractOf(linkAuthorPrs([contracted, plan('BCIN-9416')], prMap(pr(25357, '2026-10-30', { files: null })), READ_AT))
    expect(out.map((c) => [c.tc, c.covered, c.coveredBy, c.unreadFiles ?? null])).toEqual([
      ['BCIN-9416_01', null, null, [`${WD}#25357`]], ['BCIN-9416_02', null, null, [`${WD}#25357`]], ['BCIN-9416_03', false, null, null],
    ])
  })
  it('with no merged PR of the feature that changed the file, not covered', () => {
    const out = contractOf(linkAuthorPrs([contracted], prMap(pr(25357, '2026-10-30', { files: [] })), READ_AT))
    expect(out.map((c) => [c.tc, c.covered, c.coveredBy])).toEqual([['BCIN-9416_01', false, null], ['BCIN-9416_02', false, null], ['BCIN-9416_03', false, null]])
  })
})

describe('linkAuthorPrs join rules', () => {
  const searching = (facts = {}) => run('BCIN-9', 'r1', '2026-10-04', { repo: WD, authorStage: 'completed', ...facts })
  const only = (rows, prs) => linkAuthorPrs(rows, prMap(...prs), READ_AT).filter((r) => r.lane === 'author-pr')
  it('a recorded PR joins by number even when it names no key; merged / closed / open set merged true / false / null', () => {
    const rows = [recorded('BCIN-9', 'a', '2026-10-04', 1), recorded('BCIN-9', 'b', '2026-10-04', 2), recorded('BCIN-9', 'c', '2026-10-04', 3)]
    const prs = [pr(1, '2026-10-05'), pr(2, '2026-10-05', { state: 'CLOSED', mergedAt: null, firstCiGreen: false }), pr(3, '2026-10-05', { state: 'OPEN', mergedAt: null, firstCiGreen: null })]
    expect(only(rows, prs).map((r) => [r.facts.pr, r.facts.merged, r.facts.firstCiGreen, r.facts.prJoinedBy])).toEqual([[1, true, true, 'run'], [2, false, false, 'run'], [3, null, null, 'run']])
  })
  it('a run that wrote tests joins by key, then TC id, then branch name, earliest PR opened on or after the run', () => {
    expect(only([searching()], [pr(7, '2026-10-05', { keys: ['BCIN-9'] }), pr(8, '2026-09-01', { keys: ['BCIN-9'] })])[0].facts).toMatchObject({ pr: 7, prJoinedBy: 'key' })
    expect(only([searching()], [pr(7, '2026-10-05', { tcs: ['BCIN-9_02'] })])[0].facts).toMatchObject({ pr: 7, prJoinedBy: 'tc' })
    expect(only([searching()], [pr(7, '2026-10-05', { headRefName: 'codex/bcin-9-grid' }), pr(9, '2026-10-05', { headRefName: 'codex/bcin-90-grid' })])[0].facts).toMatchObject({ pr: 7, prJoinedBy: 'branch' })
  })
  it('an empty run repo no longer blocks a join; a different repo does', () => {
    expect(only([searching({ repo: null })], [pr(7, '2026-10-05', { keys: ['BCIN-9'] })])[0].facts.pr).toBe(7)
    expect(only([searching({ repo: 'other/repo' })], [pr(7, '2026-10-05', { keys: ['BCIN-9'] })]).filter((r) => r.facts.pr).map((r) => r.facts.prJoinedBy)).toEqual(['feature-key'])
  })
  it('a run that stopped before the author stage never claims a PR it did not record', () => {
    const rows = only([searching({ authorStage: 'pending' })], [pr(7, '2026-10-05', { keys: ['BCIN-9'] })])
    expect(rows.map((r) => [r.id, r.facts.prJoinedBy ?? null])).toEqual([['author-pr:BCIN-9:r1', null], [`author-pr:${WD}#7`, 'feature-key']])
  })
  it('a PR another run recorded is never claimed by a search; two searching runs: the later one wins, the earlier keeps its own row', () => {
    const rows = only([searching(), recorded('BCIN-9', 'r0', '2026-10-03', 7)], [pr(7, '2026-10-05', { keys: ['BCIN-9'] })])
    expect(rows.map((r) => r.id).sort()).toEqual(['author-pr:BCIN-9:r1', `author-pr:${WD}#7`])
    const two = only([searching(), searching({ runId: 'r2' })].map((r, i) => ({ ...r, id: `author-pr:BCIN-9:r${i + 1}` })), [pr(7, '2026-10-05', { keys: ['BCIN-9'] })])
    expect(two.map((r) => [r.id, r.facts.runId]).sort()).toEqual([['author-pr:BCIN-9:r1', 'r1'], [`author-pr:${WD}#7`, 'r2']])
  })
  it('a recorded PR missing from the GitHub cache keeps the run’s own label, unsettled', () => {
    const [row] = only([recorded('BCIN-9', 'a', '2026-10-04', 99)], [])
    expect(row).toMatchObject({ id: `author-pr:${WD}#99`, facts: { pr: `${WD}#99`, merged: null } })
  })
  // Test review 2026-11-18 (H2): the run's own record wins even when the cache lacks that PR.
  it('a run whose recorded PR is not in the cache never claims another PR by search', () => {
    const rows = only([recorded('BCIN-9', 'a', '2026-10-04', 99)], [pr(7, '2026-10-05', { keys: ['BCIN-9'] })])
    expect(rows.map((r) => [r.id, r.facts.runId, r.facts.prJoinedBy ?? null])).toEqual([
      [`author-pr:${WD}#99`, 'a', null], [`author-pr:${WD}#7`, null, 'feature-key'],
    ])
  })
  // Test review 2026-11-18 (H1): two runs that recorded the same PR give one row, the latest run's.
  it('two runs that recorded the same PR: the latest run’s row is kept, whatever the input order', () => {
    const old = recorded('BCIN-9', 'old', '2026-10-01', 7, { contract: [{ tc: 'A', purpose: null, specPath: null }] })
    const later = recorded('BCIN-9', 'new', '2026-10-05', 7, { contract: [{ tc: 'B', purpose: null, specPath: null }] })
    for (const input of [[old, later], [later, old]]) {
      const rows = only(input, [pr(7, '2026-10-06')])
      expect(rows.map((r) => [r.facts.runId, r.facts.contract.map((c) => c.tc)])).toEqual([['new', ['B']]])
    }
  })
  // Code review 2026-11-18 (H1): an older run that a later run of its feature superseded never
  // searches, so it cannot take a follow-up fix PR.
  it('an older run that wrote tests but opened no PR does not claim a follow-up PR once a later run has one', () => {
    const rows = only([searching({ runId: 'r0', date: '2026-11-01' }), recorded('BCIN-9', 'r1', '2026-11-05', 100)].map((r, i) => (i === 0 ? { ...r, date: '2026-11-01' } : r)),
      [pr(100, '2026-11-05', { keys: ['BCIN-9'] }), pr(101, '2026-11-06', { keys: ['BCIN-9'] })])
    expect(rows.map((r) => [r.id, r.facts.runId]).sort()).toEqual([['author-pr:BCIN-9:r1', 'r0'], [`author-pr:${WD}#100`, 'r1']])
  })
  // Code review 2026-11-18 (M1): a no-run PR must come on or after the feature's first plan, run or
  // author activity, and change a test file when its file list is known.
  it('a PR naming the key before the feature’s first activity, or changing no test file, is not a no-run unit', () => {
    const planned = { ...plan('BCIN-9'), date: '2026-10-25' }
    const early = only([planned], [pr(199, '2026-10-20', { keys: ['BCIN-9'] })])
    expect(early).toEqual([])
    const product = only([planned], [pr(201, '2026-10-26', { keys: ['BCIN-9'], files: ['src/app.js'] })])
    expect(product).toEqual([])
    const tests = only([planned], [pr(202, '2026-10-26', { keys: ['BCIN-9'], files: ['tests/wdio/specs/a.spec.js'] })])
    expect(tests.map((r) => r.id)).toEqual([`author-pr:${WD}#202`])
  })
  // Code review 2026-11-18 (L2): the no-run row says whether the feature has author runs at all.
  it('a no-run PR row records whether its feature has qa-wdio-author runs', () => {
    const withRun = linkAuthorPrs(ROWS, PRS, READ_AT).find((r) => r.id === `author-pr:${WD}#25162`)
    const without = linkAuthorPrs(ROWS, PRS, READ_AT).find((r) => r.id === `author-pr:${WD}#25444`)
    expect([withRun.facts.featureHasRuns, without.facts.featureHasRuns]).toEqual([true, false])
  })
  it('a feature can carry a joined PR and an earlier, unclaimed PR naming it (25313 before its backfill)', () => {
    const rows = only([{ ...plan('BCIN-9'), date: '2026-10-01' }, searching()], [pr(5, '2026-10-02', { keys: ['BCIN-9'] }), pr(7, '2026-10-05', { keys: ['BCIN-9'] })])
    expect(rows.map((r) => [r.id, r.facts.prJoinedBy]).sort()).toEqual([[`author-pr:${WD}#5`, 'feature-key'], [`author-pr:${WD}#7`, 'key']])
  })
  it('other lanes pass through unchanged', () => {
    const other = { ...plan('BCIN-9'), lane: 'defect', id: 'defect:BCIN-9' }
    expect(linkAuthorPrs([other], prMap(), READ_AT)).toEqual([other])
  })
})

// T15: fixPrs.mjs runs first; a PR a fix row claimed (recorded or matched on GitHub) is that fix's,
// so neither the run search (rule 2) nor the no-run rule (rule 3) takes it.
describe('linkAuthorPrs skips PRs a fix row already claimed', () => {
  const searching = (facts = {}) => run('BCIN-9', 'r1', '2026-10-04', { repo: WD, authorStage: 'completed', ...facts })
  const fixRow = (pr, prSource) => ({ id: `fix:direct:TC1:${pr}`, lane: 'fix', date: '2026-10-04', project: 'BCIN', view: null, job: null, model: null, source, facts: { origin: 'direct', tc: 'TC1', pr, prs: [pr], prSource } })
  const authorIds = (rows, prs) => linkAuthorPrs(rows, prMap(...prs), READ_AT).filter((r) => r.lane === 'author-pr').map((r) => [r.id, r.facts.prJoinedBy ?? null]).sort()

  it('the run search passes over a PR a fix matched on GitHub and takes the next candidate', () => {
    const prs = [pr(10, '2026-10-05', { keys: ['BCIN-9'] }), pr(11, '2026-10-06', { keys: ['BCIN-9'] })]
    expect(authorIds([searching(), fixRow(`${WD}#10`, 'github-match')], prs)).toEqual([[`author-pr:${WD}#11`, 'key']])
  })

  it('the no-run rule passes over a PR a fix recorded', () => {
    const prs = [pr(20, '2026-10-21', { keys: ['BCIN-9'] }), pr(21, '2026-10-22', { keys: ['BCIN-9'] })]
    expect(authorIds([plan('BCIN-9'), fixRow(`${WD}#20`, 'recorded')], prs)).toEqual([[`author-pr:${WD}#21`, 'feature-key']])
  })

  it('a fix row PR without prSource recorded / github-match claims nothing', () => {
    const prs = [pr(30, '2026-10-05', { keys: ['BCIN-9'] })]
    expect(authorIds([searching(), fixRow(`${WD}#30`, null)], prs)).toEqual([[`author-pr:${WD}#30`, 'key']])
  })
})
