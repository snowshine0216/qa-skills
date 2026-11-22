import { describe, expect, it } from 'vitest'
import { buildFixRows } from '../../../lib/readers/areview/fixes.mjs'
import { PR_URL, PROPOSAL, draftPr, failedCiRerun, failedLocalRed, fixOpened, openFix, proposalOnly } from './fixFixtures.mjs'

const READ_AT = '2026-11-22T12:00:00.000Z'
const deepFreeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(deepFreeze)
  return value
}
const held = (value, name) => (value === null || value === undefined ? null : { value, hash: `sha256:${name}` })
const folderRef = (f) => `automation-review/${f.runId.replace(':', '/')}/handoff/fix/${f.slug}`
const toCase = (f) => ({
  runId: f.runId, slug: f.slug, ref: folderRef(f),
  files: Object.fromEntries(Object.entries(f.files).map(([name, value]) => [name, held(value, name)])),
  result: held(f.result, 'result'), packet: held(f.packet, 'packet'),
})
const build = (fixtures, opened = []) => buildFixRows(deepFreeze({ cases: fixtures.map(toCase), opened, readAt: READ_AT }))
const only = (fixtures, opened) => {
  const out = build(fixtures, opened)
  expect(out.rows).toHaveLength(1)
  return out.rows[0]
}

describe('buildFixRows: the two real 2026-11-21 fixes', () => {
  it('failed after a red local run: a fix row of origin areview, joined to its fix folder', () => {
    const f = failedLocalRed()
    expect(only([f])).toEqual({
      id: 'fix:areview:TC97485_18:2026-11-21', lane: 'fix', date: '2026-11-21', project: null, view: null,
      job: 'LibraryWeb_Report_UndoRedo', model: null,
      facts: {
        origin: 'areview', tc: 'TC97485_18', job: 'LibraryWeb_Report_UndoRedo', caseId: f.caseId, runId: 'reporteditor:2026-11-21-2',
        step: 'implemented', approved: true, ending: 'failed', reason: 'local headless run 1 red: WDIO exited 1 (logs work/local-run-1.log)',
        pr: null, prs: [], risky: [], disposition: 'failed', localRuns: { runs: 1, green: 0, allGreen: false }, draftGate: null,
        proposals: [], at: '2026-11-21T14:45:00Z', attempts: ['2026-11-21'], actors: [], fixBotSignal: false,
        bounced: false, bouncedAt: null, outcome: 'open', fixJobsRefs: [folderRef(f)],
      },
      source: { kind: 'areview-fix', ref: folderRef(f), hash: 'sha256:result', readAt: READ_AT },
    })
  })

  it('failed because the CI rerun was not possible: three local runs green, draft gate ready, the proposal kept', () => {
    const row = only([failedCiRerun()])
    expect(row.id).toBe('fix:areview:TC90192_04:2026-11-21')
    expect(row.facts).toMatchObject({
      step: 'local-green', ending: 'failed', reason: expect.stringMatching(/^publish: CI rerun not possible/),
      localRuns: { runs: 3, green: 3, allGreen: true }, draftGate: 'ready', proposals: [PROPOSAL], pr: null, prs: [],
    })
  })
})

describe('buildFixRows: endings', () => {
  it('draft-pr: the PR from the result, publish.json and the fix-opened outcome, as owner/repo#n', () => {
    const f = draftPr()
    const row = only([f], [fixOpened(f.caseId)])
    expect(row.facts).toMatchObject({ ending: 'draft-pr', step: 'pr', pr: 'mstr-kiai/web-dossier#25300', prs: ['mstr-kiai/web-dossier#25300'], reason: null })
  })

  it('a fix-opened outcome alone (no result file yet) still ends the fix as draft-pr', () => {
    const f = draftPr()
    const row = only([{ ...f, result: null, files: { ...f.files, 'work/publish.json': undefined } }], [fixOpened(f.caseId, `${PR_URL.slice(0, -5)}25301`)])
    expect(row.facts).toMatchObject({ ending: 'draft-pr', pr: 'mstr-kiai/web-dossier#25301', step: 'pr', at: '2026-11-22T09:33:00Z' })
  })

  it('a fix-opened outcome of another case is not this fix', () => {
    const row = only([draftPr()], [fixOpened('afternoon:2026-11-22:wdio-jenkins:Other:TC1', 'https://github.com/mstr-kiai/web-dossier/pull/1')])
    expect(row.facts.prs).toEqual(['mstr-kiai/web-dossier#25300'])
  })

  it('proposal-only: the reason and the proposals from the result', () => {
    const row = only([proposalOnly()])
    expect(row.facts).toMatchObject({ ending: 'proposal-only', reason: 'the only fix is an added assertion, which needs its own approval', proposals: [PROPOSAL], step: 'approved', disposition: 'proposal-only' })
  })

  it('open: a started fix with no result has ending open, no reason and no plan approval', () => {
    const row = only([openFix()])
    expect(row).toMatchObject({ id: 'fix:areview:BCIN-152_01:2026-11-22', facts: { ending: 'open', reason: null, disposition: null, approved: null, step: 'handed', at: null } })
  })
})

describe('buildFixRows: risky changes (mirrors fixJobs: approved only when an approved plan lists the path)', () => {
  it('a flag whose paths the approved plan lists is approved; one outside the plan is not', () => {
    expect(only([draftPr()]).facts.risky).toEqual([{ flag: 'assertion_loosened', approved: true }, { flag: 'timeout_increased', approved: false }])
  })

  it('without the plan approval every risky flag is unapproved', () => {
    const f = draftPr()
    const { approval, ...unapproved } = f.files['work/fix_plan.json']
    const row = only([{ ...f, files: { ...f.files, 'work/fix_plan.json': unapproved } }])
    expect(row.facts.approved).toBe(false)
    expect(row.facts.risky).toEqual([{ flag: 'assertion_loosened', approved: false }, { flag: 'timeout_increased', approved: false }])
  })

  it('an explicit approval.approved false wins over the approved-draft mode', () => {
    const f = draftPr()
    const p = f.files['work/fix_plan.json']
    const row = only([{ ...f, files: { ...f.files, 'work/fix_plan.json': { ...p, approval: { ...p.approval, approved: false } } } }])
    expect(row.facts.approved).toBe(false)
  })
})

describe('buildFixRows: product bounce', () => {
  it('a plan that diagnosed the failure as product bounces the fix on the plan day', () => {
    const f = proposalOnly()
    const p = f.files['work/fix_plan.json']
    const row = only([{ ...f, files: { ...f.files, 'work/fix_plan.json': { ...p, diagnosis: { classification: ' Product ' } } } }])
    expect(row.facts).toMatchObject({ bounced: true, bouncedAt: '2026-11-22' })
  })
})

describe('buildFixRows: identity and quarantine', () => {
  it('the caseId comes from the session file, else the plan approval, else the handoff packet', () => {
    const f = failedLocalRed()
    const { approval, ...noApproval } = f.files['work/fix_plan.json']
    const fromPlan = { ...f, files: { ...f.files, 'fix-session.json': undefined } }
    const fromPacket = { ...fromPlan, files: { ...fromPlan.files, 'work/fix_plan.json': noApproval } }
    expect(only([fromPlan]).facts.caseId).toBe(f.caseId)
    expect(only([fromPacket]).facts.caseId).toBe(f.caseId)
  })

  it('a folder whose case cannot be named, or whose caseId is not its slug, is quarantined', () => {
    const f = openFix()
    const nameless = { ...f, packet: null, files: { 'work/worktree.json': f.files['work/worktree.json'] } }
    const other = { ...f, files: { ...f.files, 'fix-session.json': { ...f.files['fix-session.json'], caseId: 'afternoon:2026-11-22:wdio-jenkins:Other:TC1' } } }
    const out = build([nameless, other])
    expect(out.rows).toEqual([])
    expect(out.quarantine).toEqual([
      { ref: `output/${folderRef(f)}`, reason: 'FIX_WITHOUT_CASE', detail: null, kind: 'fix' },
      { ref: `output/${folderRef(f)}`, reason: 'FIX_CASE_MISMATCH', detail: 'afternoon:2026-11-22:wdio-jenkins:Other:TC1', kind: 'fix' },
    ])
  })

  it('a fix with no dated file is quarantined', () => {
    const f = openFix()
    const out = build([{ ...f, files: { 'fix-session.json': { caseId: f.caseId } } }])
    expect(out.quarantine).toEqual([{ ref: `output/${folderRef(f)}`, reason: 'FIX_WITHOUT_DATE', detail: null, kind: 'fix' }])
  })

  it('rows are sorted by id and the source hash falls back to the plan when there is no result', () => {
    const out = build([openFix(), failedLocalRed(), failedCiRerun()])
    expect(out.rows.map((r) => r.id)).toEqual(['fix:areview:BCIN-152_01:2026-11-22', 'fix:areview:TC90192_04:2026-11-21', 'fix:areview:TC97485_18:2026-11-21'])
    expect(out.rows[0].source.hash).toBe('sha256:fix-session.json')
  })
})
