// Evidence bundle (SPEC-data-accuracy §4.7): ledger rows + a folder listing → plan, run and
// session sections. Pure: real values in, real values out.
import { describe, expect, it } from 'vitest'
import { restepItems, restepLive } from '../../lib/queue/restepItems.mjs'
import { bundleScope, evidenceBundle, evidenceTarget } from '../../lib/ui/evidenceBundle.mjs'

const RUN = 'qa-test-run/BCIN-1/runs/20261101-0900'
const OLD = 'qa-test-run/BCIN-1-web/runs/20261020-old'
const PLAN = 'qa-test-plan/BCIN-1'

const runEntry = (over = {}) => ({
  folder: 'BCIN-1', run: '20261101-0900', ref: RUN, hasResults: true,
  issues: [{ id: 'I-01', title: 'Cancel execution shows unsupported report type', file: `${RUN}/findings/issues/I-01.md` }],
  issueAudits: [{ id: 'I-01', file: `${RUN}/audit/I-01.md` }],
  caseAudits: [
    { tc: 'TC-01', title: 'Cancel execution of a prompted report keeps the editor', file: `${RUN}/audit/cases/TC-01.md` },
    { tc: 'TC-02', title: 'Sort grid by metric', file: `${RUN}/audit/cases/TC-02.md` },
  ],
  excluded: [
    { id: 'X-01', title: 'Cancel execution of prompted report flakes on slow server', file: `${RUN}/findings/excluded/X-01.md` },
    { id: 'X-02', title: 'Owner manual lane', file: `${RUN}/findings/excluded/X-02.md` },
  ],
  evidence: [`${RUN}/evidence/TC-01-a.png`, `${RUN}/evidence/TC-010-b.png`, `${RUN}/evidence/TC-01/c.png`, `${RUN}/evidence/I-01-d.png`, `${RUN}/evidence/TC-02-e.png`],
  receipts: [{ file: `${RUN}/receipts/session-claude-s1.json`, runtime: 'claude', sessionId: 's1' }],
  laneBrief: `${RUN}/work/lane-brief.md`,
  ...over,
})
const oldEntry = () => ({ ...runEntry(), folder: 'BCIN-1-web', run: '20261020-old', ref: OLD, hasResults: false, issues: [], issueAudits: [], caseAudits: [], excluded: [], evidence: [], receipts: [], laneBrief: null })

const LISTING = Object.freeze({
  featureKey: 'BCIN-1',
  plan: {
    folder: PLAN,
    frozen: { path: `${PLAN}/draft.frozen.md`, provenance: { kind: 'frozen at approval', source: 'test-plan.md', frozenAt: '2026-11-01T00:00:00.000Z' } },
    caseFiles: [`${PLAN}/cases/functional.md`],
    cases: [
      { tc: 'TC-01', title: 'Cancel execution of a prompted report keeps the editor', file: `${PLAN}/draft.frozen.md` },
      { tc: 'TC-02', title: 'Sort grid by metric', file: `${PLAN}/draft.frozen.md` },
    ],
    receipts: [{ file: `${PLAN}/receipts/session-claude-p1.json`, runtime: 'claude', sessionId: 'p1' }],
  },
  runs: [oldEntry(), runEntry()],
})

const defect = (facts = {}, corrections = []) => ({
  id: 'defect:BCIN-9', lane: 'defect', date: '2026-11-02',
  facts: { summary: '[Report Filter] Cancel execution of prompted report shows unsupported', escapeFeature: 'BCIN-1', escapeState: 'confirmed', missedAt: 'plan', resolution: null, status: 'To Do', labels: [], ...facts },
  corrections,
})
const runRow = { id: `run-finding:BCIN-1:20261101-0900:run`, lane: 'run-finding', date: '2026-11-01', model: 'claude-opus-5-5', facts: { kind: 'run', feature: 'BCIN-1', run: '20261101-0900', planKey: 'BCIN-1', runState: 'finished' } }
const finding = (facts = {}) => ({
  id: 'run-finding:BCIN-1:20261101-0900:I-01', lane: 'run-finding', date: '2026-11-01',
  facts: {
    kind: 'finding', feature: 'BCIN-1', run: '20261101-0900', findingId: 'I-01', issueId: 'I-01', title: 'Cancel execution shows unsupported report type',
    issueKind: 'confirmed', cases: ['TC-01'], seen: '2 of 2', jiraKey: 'BCIN-9', jiraKeySource: 'issue-file',
    sourceRef: `${RUN}/findings/issues/I-01.md`, auditRef: `${RUN}/audit/I-01.md`, planKey: 'BCIN-1', ...facts,
  },
})
const usage = { id: 'session-usage:claude:s1', lane: 'session-usage', model: 'claude-sonnet-5', facts: { costUsd: 12.5, primaryModel: 'claude-sonnet-5' } }

describe('evidenceTarget', () => {
  const rows = [defect(), runRow, finding()]
  it('accepts a defect row and a run finding', () => {
    expect(evidenceTarget(rows, 'defect:BCIN-9')).toEqual({ ok: true, row: rows[0] })
    expect(evidenceTarget(rows, finding().id).ok).toBe(true)
  })
  it('a verify row is a target (SPEC-unit-details §2.7)', () => {
    const verify = { id: 'verify:BCIN-1', lane: 'verify', facts: {} }
    expect(evidenceTarget([verify], 'verify:BCIN-1')).toEqual({ ok: true, row: verify })
  })
  it('404 for an unknown id, 400 for a run row, another lane or no id', () => {
    expect(evidenceTarget(rows, 'defect:NOPE-1')).toEqual({ ok: false, status: 404, code: 'UNKNOWN_ROW' })
    expect(evidenceTarget(rows, runRow.id)).toEqual({ ok: false, status: 400, code: 'NOT_EVIDENCE_TARGET' })
    expect(evidenceTarget([...rows, usage], usage.id)).toEqual({ ok: false, status: 400, code: 'NOT_EVIDENCE_TARGET' })
    expect(evidenceTarget(rows, '')).toEqual({ ok: false, status: 400, code: 'MISSING_ID' })
  })
})

describe('bundleScope', () => {
  it('a defect scopes to its escape feature and the run folders whose plan key is that feature', () => {
    const rows = [defect(), runRow, { ...runRow, id: 'x', facts: { ...runRow.facts, feature: 'BCIN-1-web', run: 'r' } }, { ...runRow, id: 'y', facts: { ...runRow.facts, feature: 'BCIN-2', planKey: 'BCIN-2' } }]
    expect(bundleScope(defect(), rows)).toEqual({ featureKey: 'BCIN-1', planFolder: null, runFolders: ['BCIN-1', 'BCIN-1-web'], caseId: null })
  })
  it('a finding scopes to its plan key, falling back to its folder key', () => {
    expect(bundleScope(finding(), [runRow]).featureKey).toBe('BCIN-1')
    expect(bundleScope(finding({ planKey: undefined, feature: 'BCIN-7-ios' }), []).featureKey).toBe('BCIN-7')
  })
})

describe('evidenceBundle header', () => {
  it('carries the defect key, title, feature, state, missed-at, counted and the owner answers', () => {
    const b = evidenceBundle(defect({}, [{ field: 'facts.missedAt', to: 'plan', reason: 'plan should cover it', at: '2026-11-17T00:00:00Z' }]), [defect(), runRow], LISTING)
    expect(b.kind).toBe('defect')
    expect(b.header).toMatchObject({ key: 'BCIN-9', title: defect().facts.summary, feature: 'BCIN-1', status: 'To Do', resolution: null, escapeState: 'confirmed', missedAt: 'plan', counted: true })
    expect(b.header.answers).toEqual([{ field: 'missedAt', to: 'plan', reason: 'plan should cover it', at: '2026-11-17T00:00:00Z' }])
  })
  it("a confirmed Won't Fix escape is not counted", () => {
    expect(evidenceBundle(defect({ resolution: 'Will Not Fix' }), [], LISTING).header.counted).toBe(false)
  })
})

// The panel's missed-at callout reads header.restep; the queue's re-step logic decides it.
describe('evidenceBundle header.restep', () => {
  it('is restepLive(defect, rows) for a defect target', () => {
    const rows = [defect(), runRow, finding()]
    const b = evidenceBundle(defect(), rows, LISTING)
    expect(b.header.restep).toEqual(restepLive(defect(), rows))
    expect(b.header.restep).toHaveProperty('live')
    expect(Array.isArray(b.header.restep.issues)).toBe(true)
  })
  it('is live exactly when the queue has a re-step card for the defect', () => {
    const cases = [
      [defect(), runRow, finding()],
      [defect({ missedAt: 'run' }), runRow, finding()],
      [defect({ missedAt: 'filing' }), runRow, finding()],
      [defect({ restepKept: [finding().id] }), runRow, finding()],
      [defect(), runRow],
    ]
    for (const rows of cases) {
      const card = restepItems(rows).some((c) => c.rowId === rows[0].id)
      expect(evidenceBundle(rows[0], rows, LISTING).header.restep.live).toBe(card)
    }
  })
  it('a run finding target carries no re-step', () => {
    expect(evidenceBundle(finding(), [defect(), runRow, finding()], LISTING).header.restep ?? null).toBeNull()
  })
})

describe('evidenceBundle plan', () => {
  it('a linked issue gives the frozen draft, its provenance, the covering cases and no title guess', () => {
    const { plan } = evidenceBundle(defect(), [defect(), runRow, finding()], LISTING)
    expect(plan.state).toBe('frozen')
    expect(plan.frozen).toEqual(LISTING.plan.frozen)
    expect(plan.current).toBeNull()
    expect(plan.cases).toEqual([{ tc: 'TC-01', title: 'Cancel execution of a prompted report keeps the editor', source: 'linked issue' }])
    expect(plan.closest).toEqual([])
    expect(plan.receipts[0]).toMatchObject({ sessionId: 'p1' })
    expect(plan.receipts[0]).not.toHaveProperty('transcript') // T39: no transcript location
  })
  it('without a link, the closest plan cases by title, labelled not confirmed', () => {
    const { plan } = evidenceBundle(defect(), [defect(), runRow], LISTING)
    expect(plan.cases).toEqual([])
    expect(plan.closest).toHaveLength(1)
    expect(plan.closest[0]).toMatchObject({ tc: 'TC-01', label: 'closest by title, not confirmed' })
    expect(plan.closest[0].score).toBeGreaterThanOrEqual(0.3)
  })
  it('no frozen draft → the current plan case files, labelled current plan, not frozen', () => {
    const listing = { ...LISTING, plan: { ...LISTING.plan, frozen: null } }
    const { plan } = evidenceBundle(defect(), [], listing)
    expect(plan.state).toBe('current')
    expect(plan.current).toEqual({ label: 'current plan, not frozen', files: [`${PLAN}/cases/functional.md`] })
  })
  it('no plan folder → state none, empty lists', () => {
    const { plan } = evidenceBundle(defect(), [], { featureKey: 'BCIN-1', plan: { folder: null, frozen: null, caseFiles: [], cases: [], receipts: [] }, runs: [] })
    expect(plan).toMatchObject({ state: 'none', frozen: null, current: null, cases: [], closest: [], receipts: [] })
  })
})

describe('evidenceBundle runs', () => {
  const rows = [defect(), runRow, finding(), usage]
  const runOf = (b) => b.runs.find((r) => r.run === '20261101-0900')

  it('lists every run of the feature, oldest first; a folder without test-results.md is unread', () => {
    const b = evidenceBundle(defect(), rows, LISTING)
    expect(b.runs.map((r) => [r.folder, r.run, r.unread])).toEqual([['BCIN-1-web', '20261020-old', true], ['BCIN-1', '20261101-0900', false]])
    expect(b.runs[0]).toMatchObject({ results: null, linked: [], closestCases: [], excluded: [], shots: [] })
    expect(runOf(b)).toMatchObject({ date: '2026-11-01', state: 'finished', results: `${RUN}/test-results.md` })
  })
  it('the linked issue brings its file, audit, case audits and the screenshots of its cases', () => {
    const r = runOf(evidenceBundle(defect(), rows, LISTING))
    expect(r.linked).toEqual([{
      rowId: finding().id, findingId: 'I-01', issueId: 'I-01', title: finding().facts.title, jiraKeySource: 'issue-file',
      file: `${RUN}/findings/issues/I-01.md`, audit: `${RUN}/audit/I-01.md`, cases: [{ tc: 'TC-01', audit: `${RUN}/audit/cases/TC-01.md` }],
    }])
    expect(r.closestCases).toEqual([])
    expect(r.shots).toEqual([`${RUN}/evidence/I-01-d.png`, `${RUN}/evidence/TC-01-a.png`, `${RUN}/evidence/TC-01/c.png`])
  })
  it('caps screenshots at 6', () => {
    const evidence = Array.from({ length: 9 }, (_, i) => `${RUN}/evidence/TC-01-${i}.png`)
    const listing = { ...LISTING, runs: [runEntry({ evidence })] }
    expect(runOf(evidenceBundle(defect(), rows, listing)).shots).toHaveLength(6)
  })
  it('shares the cap across ids, one screenshot per id in turn, so a later case is not crowded out', () => {
    const evidence = [...Array.from({ length: 8 }, (_, i) => `${RUN}/evidence/TC-01-${i}.png`), `${RUN}/evidence/TC-02-x.png`]
    const listing = { ...LISTING, runs: [runEntry({ evidence })] }
    const two = finding({ cases: ['TC-01', 'TC-02'] })
    const shots = runOf(evidenceBundle(defect(), [defect(), runRow, two], listing)).shots
    expect(shots).toHaveLength(6)
    expect(shots.slice(0, 2)).toEqual([`${RUN}/evidence/TC-01-0.png`, `${RUN}/evidence/TC-02-x.png`])
  })
  it('nothing linked → the closest case audits by title, labelled, and their screenshots', () => {
    const r = runOf(evidenceBundle(defect(), [defect(), runRow], LISTING))
    expect(r.linked).toEqual([])
    expect(r.closestCases).toEqual([{ tc: 'TC-01', title: 'Cancel execution of a prompted report keeps the editor', audit: `${RUN}/audit/cases/TC-01.md`, score: expect.any(Number), label: 'closest by title, not confirmed' }])
    expect(r.shots).toEqual([`${RUN}/evidence/TC-01-a.png`, `${RUN}/evidence/TC-01/c.png`])
  })
  it('matches a case audit by its plan title when the audit heading has none (`# TC-01 — blocked`)', () => {
    const caseAudits = [{ tc: 'TC-01', title: 'TC-01 — blocked', file: `${RUN}/audit/cases/TC-01.md` }, { tc: 'TC-07', title: 'blocked', file: `${RUN}/audit/cases/TC-07.md` }]
    const listing = { ...LISTING, runs: [runEntry({ caseAudits })] }
    const r = runOf(evidenceBundle(defect({ summary: 'Cancel execution of prompted report blocked' }), [defect(), runRow], listing))
    expect(r.closestCases.map((c) => [c.tc, c.title])).toEqual([['TC-01', 'Cancel execution of a prompted report keeps the editor']])
  })
  it('an older DC finding with the key links without an issue file and still shows the closest cases', () => {
    const dc = finding({ findingId: 'DC-1', issueId: undefined, title: undefined, cases: undefined, sourceRef: undefined, auditRef: undefined, jiraKeySource: undefined })
    const r = runOf(evidenceBundle(defect(), [defect(), runRow, { ...dc, id: 'run-finding:BCIN-1:20261101-0900:DC-1' }], LISTING))
    expect(r.linked).toEqual([{ rowId: 'run-finding:BCIN-1:20261101-0900:DC-1', findingId: 'DC-1', issueId: null, title: null, jiraKeySource: null, file: null, audit: null, cases: [] }])
    expect(r.closestCases.map((c) => c.tc)).toEqual(['TC-01'])
  })
  it('excluded items with title overlap 0.3 or more: the run saw something similar and excluded it', () => {
    const r = runOf(evidenceBundle(defect(), rows, LISTING))
    expect(r.excluded).toEqual([{ id: 'X-01', title: LISTING.runs[1].excluded[0].title, file: `${RUN}/findings/excluded/X-01.md`, score: expect.any(Number), label: 'the run saw something similar and excluded it, not confirmed' }])
  })
  // T41: a stored session-usage row is never read; the model is the run row's (its record's), the cost is on the records.
  it('session: receipt session id, the run row\'s model, cost not recorded, lane brief; no transcript location (T39)', () => {
    const r = runOf(evidenceBundle(defect(), rows, LISTING))
    expect(r.session).toEqual({
      receipts: [{ file: `${RUN}/receipts/session-claude-s1.json`, runtime: 'claude', sessionId: 's1', model: 'claude-opus-5-5', costUsd: null, startedAt: null, endedAt: null }],
      laneBrief: `${RUN}/work/lane-brief.md`,
    })
  })
  it('an unsafe receipt still shows the run row\'s model', () => {
    const listing = { ...LISTING, runs: [runEntry({ receipts: [{ file: 'f', runtime: 'claude', sessionId: '../etc' }] })] }
    const r = runOf(evidenceBundle(defect(), [defect(), runRow], listing))
    expect(r.session.receipts[0]).toMatchObject({ model: 'claude-opus-5-5', costUsd: null })
  })
})

describe('evidenceBundle for a run finding', () => {
  it('puts its own run first and links itself there', () => {
    const b = evidenceBundle(finding(), [defect(), runRow, finding()], LISTING)
    expect(b.kind).toBe('finding')
    expect(b.header).toMatchObject({ key: 'BCIN-9', findingId: 'I-01', title: finding().facts.title, feature: 'BCIN-1', run: '20261101-0900', escapeState: 'confirmed', counted: true })
    expect(b.runs[0].run).toBe('20261101-0900')
    expect(b.runs[0].linked.map((l) => l.rowId)).toEqual([finding().id])
  })
  it('a finding with no key and no defect still builds, with an empty escape state', () => {
    const b = evidenceBundle(finding({ jiraKey: null }), [runRow], LISTING)
    expect(b.header).toMatchObject({ key: null, escapeState: null, counted: null })
  })
})

describe('missing pieces say none, never throw', () => {
  it('an empty listing gives a none plan and no runs', () => {
    const b = evidenceBundle(defect(), [defect()], {})
    expect(b.plan.state).toBe('none')
    expect(b.runs).toEqual([])
  })
  it('a run entry missing its lists still builds', () => {
    const b = evidenceBundle(defect(), [defect()], { plan: null, runs: [{ folder: 'BCIN-1', run: 'r1', ref: 'qa-test-run/BCIN-1/runs/r1', hasResults: true }] })
    expect(b.runs[0]).toMatchObject({ unread: false, linked: [], closestCases: [], excluded: [], shots: [], session: { receipts: [], laneBrief: null } })
  })
})
