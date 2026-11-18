// Evidence for one plan case (SPEC-data-accuracy §4.9): the scenario bundle → dialog HTML. Pure;
// every string escaped.
import { describe, expect, it } from 'vitest'
import { evidencePanel } from '../../../ui/js/render/evidencePanel.js'

const PLAN = 'qa-test-plan/BCIN-6386'
const RUN = 'qa-test-run/BCIN-6386/runs/20261117-1439'
const session = (id, extra = {}) => ({
  file: `${PLAN}/receipts/session-claude-${id}.json`, runtime: 'claude', sessionId: id, model: 'claude-opus-5-5', costUsd: 8.446,
  transcript: `~/.claude/projects/…/${id}.jsonl`, startedAt: '2026-11-17T02:27:16.999Z', endedAt: '2026-11-17T02:49:58.686Z', role: 'wrote the frozen draft', ...extra,
})
const executedRun = {
  folder: 'BCIN-6386', run: '20261117-1439', ref: RUN, date: '2026-11-17', state: 'finished', unread: false, executed: true,
  results: `${RUN}/test-results.md`, audit: { file: `${RUN}/audit/cases/TC-31.md`, heading: 'Embedded <owner>', result: 'pass' },
  shots: [`${RUN}/evidence/TC-31-a.png`], issues: [{ issueId: 'I-02', title: 'Half <b>changed</b>', file: `${RUN}/findings/issues/I-02.md` }],
  session: { receipts: [session('r1', { file: `${RUN}/receipts/session-claude-r1.json`, role: undefined })], laneBrief: `${RUN}/work/lane-brief.md` },
}
const idleRun = { ...executedRun, run: '20261118-0952', ref: 'qa-test-run/BCIN-6386/runs/20261118-0952', executed: false, audit: null, shots: [], issues: [], session: { receipts: [], laneBrief: null } }
const oldRun = { ...idleRun, run: '20261027-r2', unread: true, results: null }
const bundle = (patch = {}) => ({
  id: 'plan-scenario:BCIN-6386:scenario:TC-31', kind: 'scenario',
  header: {
    key: 'TC-31', title: 'Embedded <i>editing</i>', feature: 'BCIN-6386', folder: 'BCIN-6386', planStatus: 'approved',
    inDraft: false, inApproved: true, planApproved: true, matchedBy: null, matchUnclear: false, answers: [],
    precision: null, recall: { hit: false, reason: { code: 'case-added', text: 'in the approved plan, not in the frozen AI draft (added in review or a later revision)' } },
    ...patch.header,
  },
  coverage: {
    feature: 'BCIN-6386', approved: 54, covered: 29, notCovered: ['TC-31', 'TC-32'], drafted: 30, dropped: ['TC-15'], pending: 0,
    runsRead: 1, executed: 40, notExecuted: ['TC-50'], ...patch.coverage,
  },
  plan: {
    folder: PLAN, frozen: { path: `${PLAN}/draft.frozen.md`, provenance: { kind: 'frozen at approval', frozenAt: '2026-11-17T02:28:49.827Z' } },
    briefing: `${PLAN}/briefing.md`, draftCase: null,
    approvedCase: { file: `${PLAN}/cases/compatibility.md`, excerpt: '##### TC-31 [P2] Embedded <script>x</script>\n1. Open.' },
    sessions: [session('0bd7e226'), session('4d2cb4ab', { role: 'after the frozen draft', file: null, startedAt: '2026-11-17T08:00:00.000Z' })],
    ...patch.plan,
  },
  runs: patch.runs ?? [executedRun, idleRun, oldRun],
})

describe('plan case evidence: header', () => {
  it('names the case, its plan and its standing in both rates with the reason', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('<h2 id="evidence-title"><span class="mono">TC-31</span> Embedded &lt;i&gt;editing&lt;/i&gt;</h2>')
    expect(html).toContain('Evidence · plan case')
    expect(html).toContain('feature BCIN-6386 · plan approved')
    expect(html).toMatch(/Plan recall<\/b> <span class="chip chip-fail">miss<\/span> in the approved plan, not in the frozen AI draft/)
    expect(html).toContain('Plan precision</b> <span class="note">not counted: not in the frozen AI draft</span>')
    expect(html).toContain('data-close')
  })
  it('a kept case shows hit chips and how it was matched', () => {
    const html = evidencePanel(bundle({ header: { inDraft: true, matchedBy: 'id', precision: { hit: true, reason: { text: 'kept' } }, recall: { hit: true, reason: { text: 'in both' } } } }))
    expect(html).toMatch(/Plan precision<\/b> <span class="chip chip-ok">hit<\/span> kept/)
    expect(html).toContain('matched by id')
  })
})

describe('plan case evidence: coverage of the plan', () => {
  it('covered vs not covered, dropped and executed, with the ids', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('Coverage of the BCIN-6386 plan')
    expect(html).toContain('<b>29</b> of <b>54</b> approved cases were in the frozen AI draft')
    expect(html).toContain('<b>2</b> were not')
    expect(html).toContain('<span class="mono">TC-31, TC-32</span>')
    expect(html).toContain('<b>30</b> drafted · <b>1</b> dropped from the approved plan')
    expect(html).toContain('<b>40</b> of <b>54</b> approved cases have a case audit in 1 read run')
    expect(html).toContain('<span class="mono">TC-50</span>')
  })
  it('no read run says so instead of a zero', () => {
    expect(evidencePanel(bundle({ coverage: { runsRead: 0, executed: 0, notExecuted: [] } }))).toContain('No run of this feature was read, so execution is unknown.')
  })
})

describe('plan case evidence: the case in the plan', () => {
  it('the frozen draft side says it is absent, the approved side shows the escaped text and opens the file', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('Not in the frozen AI draft.')
    expect(html).toContain('<pre class="evidence-text evidence-excerpt">##### TC-31 [P2] Embedded &lt;script&gt;x&lt;/script&gt;\n1. Open.</pre>')
    expect(html).not.toContain('<script>')
    expect(html).toContain(`data-evidence-open="${PLAN}/cases/compatibility.md"`)
  })
  it('lists the frozen draft with its provenance and the briefing', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain(`data-evidence-open="${PLAN}/draft.frozen.md"`)
    expect(html).toContain('Frozen AI draft (frozen at approval, 2026-11-17T02:28:49.827Z)')
    expect(html).toContain(`data-evidence-open="${PLAN}/briefing.md"`)
  })
})

describe('plan case evidence: plan sessions', () => {
  it('each session with its role, time, cost and transcript location; a ledger-only session has no receipt button', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('<span class="stage-tag">wrote the frozen draft</span>')
    expect(html).toContain('<span class="stage-tag">after the frozen draft</span>')
    expect(html).toContain('2026-11-17 02:27 UTC')
    expect(html).toContain('$8.45')
    expect(html).toContain('~/.claude/projects/…/0bd7e226.jsonl')
    expect(html).toContain('no receipt file; from the cost ledger')
  })
  it('no session says the trace is missing', () => {
    expect(evidencePanel(bundle({ plan: { sessions: [] } }))).toContain('No plan session was recorded for this plan')
  })
})

describe('plan case evidence: runs', () => {
  it('a run that executed the case opens first with its case audit, issues naming it and screenshots', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('Runs of BCIN-6386')
    expect(html).toMatch(/<details class="evidence-run" open>\s*<summary><span class="mono">20261117-1439<\/span>.*chip-ok">executed: pass<\/span>/s)
    expect(html).toContain(`data-evidence-open="${RUN}/audit/cases/TC-31.md"`)
    expect(html).toContain('Named in <b class="mono">I-02</b> Half &lt;b&gt;changed&lt;/b&gt;')
    expect(html).toContain(`data-evidence-open="${RUN}/evidence/TC-31-a.png"`)
    expect(html).toContain(`data-evidence-open="${RUN}/work/lane-brief.md"`)
  })
  it('a read run without the case says not executed; an old folder says not read', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('chip-fail">not executed</span>')
    expect(html).toContain('older format, not read')
  })
  it('the chip carries the audit result: blocked is executed but not a pass; an audit that says not run is not executed', () => {
    const blocked = evidencePanel(bundle({ runs: [{ ...executedRun, audit: { ...executedRun.audit, result: 'blocked' } }] }))
    expect(blocked).toContain('chip-pending">executed: blocked</span>')
    const other = evidencePanel(bundle({ runs: [{ ...executedRun, audit: { ...executedRun.audit, result: 'other' } }] }))
    expect(other).toContain('chip-pending">executed, see the case audit</span>')
    const notRun = evidencePanel(bundle({ runs: [{ ...executedRun, executed: false, audit: { ...executedRun.audit, result: 'not run' } }] }))
    expect(notRun).toContain('chip-fail">case audit says not run</span>')
    expect(notRun).toContain(`data-evidence-open="${RUN}/audit/cases/TC-31.md"`)
  })
  it('an unread run with session receipts has no test-results.md yet', () => {
    const html = evidencePanel(bundle({ runs: [{ ...oldRun, session: { receipts: [session('r9')], laneBrief: null } }] }))
    expect(html).toContain('chip-pending">no test-results.md yet</span>')
    expect(html).not.toContain('older format')
  })
  it('no runs at all says none', () => {
    expect(evidencePanel(bundle({ runs: [] }))).toMatch(/Runs of BCIN-6386<\/h3>\s*<ul class="evidence-list"><li class="note">none<\/li><\/ul>/)
  })
})
