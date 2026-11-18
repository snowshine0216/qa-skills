// Evidence panel (SPEC-data-accuracy §4.7): bundle JSON → dialog HTML. Pure; every string escaped.
import { describe, expect, it } from 'vitest'
import { evidencePanel } from '../../../ui/js/render/evidencePanel.js'

const RUN = 'qa-test-run/BCIN-6386/runs/20261117-1439'
const receipt = (id, extra = {}) => ({
  file: `${RUN}/receipts/session-claude-${id}.json`, runtime: 'claude', sessionId: id, model: 'claude-opus-5-5', costUsd: 99.1259,
  transcript: `~/.claude/projects/…/${id}.jsonl`, ...extra,
})
const linkedRun = {
  folder: 'BCIN-6386', run: '20261117-1439', ref: RUN, date: '2026-11-17', state: 'finished', unread: false, results: `${RUN}/test-results.md`,
  linked: [{
    rowId: 'run-finding:x:I-03', findingId: 'I-03', issueId: 'I-03', title: 'Opening <b>by URL</b> removes', jiraKeySource: 'filing-table',
    file: `${RUN}/findings/issues/I-03.md`, audit: `${RUN}/audit/I-03.md`, cases: [{ tc: 'TC-32', audit: `${RUN}/audit/cases/TC-32.md` }, { tc: 'TC-19', audit: null }],
  }],
  closestCases: [], excluded: [{ id: 'X-02', title: 'Similar thing', file: `${RUN}/findings/excluded/X-02.md`, score: 0.4, label: 'the run saw something similar and excluded it, not confirmed' }],
  shots: [`${RUN}/evidence/TC-32-01-copy.png`],
  session: { receipts: [receipt('8c1ae057-8daf-4e4a-9f80-3a023d00e929')], laneBrief: `${RUN}/work/lane-brief.md` },
}
const otherRun = {
  folder: 'BCIN-6386', run: '20261118-0952', ref: 'qa-test-run/BCIN-6386/runs/20261118-0952', date: '2026-11-18', state: 'running', unread: false,
  results: 'qa-test-run/BCIN-6386/runs/20261118-0952/test-results.md', linked: [], excluded: [], shots: [],
  closestCases: [{ tc: 'TC-07', title: 'x on attribute', audit: 'qa-test-run/BCIN-6386/runs/20261118-0952/audit/cases/TC-07.md', score: 0.36, label: 'closest by title, not confirmed' }],
  session: { receipts: [], laneBrief: null },
}
const unreadRun = {
  folder: 'BCIN-6386', run: '20261027-r2', ref: 'qa-test-run/BCIN-6386/runs/20261027-r2', date: null, state: null, unread: true,
  results: null, linked: [], closestCases: [], excluded: [], shots: [], session: { receipts: [], laneBrief: null },
}
const header = (patch = {}) => ({
  key: 'BCIN-10864', findingId: null, title: 'Report <script>alert(1)</script>', feature: 'BCIN-6386', run: null, status: 'To Do',
  resolution: null, escapeState: 'ai-found', missedAt: null, counted: true, answers: [], ...patch,
})
const plan = (patch = {}) => ({
  state: 'frozen', folder: 'qa-test-plan/BCIN-6386',
  frozen: { path: 'qa-test-plan/BCIN-6386/draft.frozen.md', provenance: { kind: 'frozen at approval', source: 'test-plan.md', frozenAt: '2026-11-17T02:28:49.827Z' } },
  current: null, cases: [{ tc: 'TC-19', title: 'x in pause mode', source: 'linked issue' }], closest: [],
  receipts: [receipt('0bd7e226-a499-40d9-935d-c0879a9b7f33', { file: 'qa-test-plan/BCIN-6386/receipts/session-claude-0bd7e226.json' })], ...patch,
})
const bundle = (patch = {}) => ({ id: 'defect:BCIN-10864', kind: 'defect', header: header(), plan: plan(), runs: [linkedRun, otherRun, unreadRun], ...patch })

describe('evidence panel header', () => {
  it('names the defect, links its key and escapes the title', () => {
    const html = evidencePanel(bundle())
    expect(html).toMatch(/<h2 id="evidence-title">[\s\S]*BCIN-10864[\s\S]*Report &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/h2>/)
    expect(html).not.toContain('<script>')
    expect(html).toContain('BCIN-6386')
    expect(html).toContain('data-close')
  })
  it('shows resolution, escape state and missed-at, and tags a Won\'t Fix escape as not counted', () => {
    const html = evidencePanel(bundle({ header: header({ resolution: 'Will Not Fix', escapeState: 'confirmed', missedAt: 'run', counted: false }) }))
    expect(html).toContain('Will Not Fix')
    expect(html).toContain('confirmed')
    expect(html).toMatch(/missed at[^<]*run/i)
    expect(html).toContain('Won’t Fix, not counted')
    expect(evidencePanel(bundle())).not.toContain('not counted')
  })
  it('lists your answers with their reasons, escaped', () => {
    const html = evidencePanel(bundle({ header: header({ answers: [{ field: 'missedAt', to: 'run', reason: 'plan <huge>', at: '2026-11-17' }] }) }))
    expect(html).toContain('Your answers')
    expect(html).toContain('missedAt')
    expect(html).toContain('plan &lt;huge&gt;')
  })
  it('a run finding shows its finding id and run', () => {
    const html = evidencePanel(bundle({ kind: 'finding', header: header({ key: null, findingId: 'I-03', run: '20261117-1439', issueKind: 'product' }) }))
    expect(html).toMatch(/<h2 id="evidence-title">[\s\S]*I-03/)
    expect(html).toContain('20261117-1439')
  })
})

describe('missed-at callout (from header.restep, never re-derived in the page)', () => {
  const live = (issues) => ({ live: true, issues })
  const calloutOf = (html) => /<p class="evidence-callout">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? null

  it('appears when the bundle says the re-step card is live, worded with the actual missed-at and issue ids', () => {
    const html = evidencePanel(bundle({ header: header({ missedAt: 'run', restep: live([{ issueId: 'I-03', run: '20261117-1439' }]) }) }))
    expect(calloutOf(html)).toBe('The run reported this as I-03 (20261117-1439), but your answer says missed at run. A card in Needs your input asks whether to change missed-at to <b>filing</b>.')
  })

  it('names every reported issue, escaped', () => {
    const issues = [{ issueId: 'I-03', run: '20261117-1439' }, { issueId: 'I-<7>', run: null }]
    const html = evidencePanel(bundle({ header: header({ missedAt: 'plan', restep: live(issues) }) }))
    expect(calloutOf(html)).toMatch(/^The run reported this as I-03 \(20261117-1439\), I-&lt;7&gt;, but your answer says missed at plan\./)
  })

  it('is absent when the re-step is not live or the bundle has none, whatever the runs show', () => {
    expect(evidencePanel(bundle({ header: header({ missedAt: 'plan', restep: { live: false, issues: [{ issueId: 'I-03', run: 'r' }] } }) }))).not.toContain('evidence-callout')
    expect(evidencePanel(bundle({ header: header({ missedAt: 'plan' }) }))).not.toContain('evidence-callout')
    expect(evidencePanel(bundle({ header: header({ missedAt: 'plan', restep: null }) }))).not.toContain('evidence-callout')
  })
})

describe('plan section', () => {
  it('opens the frozen draft and names the covering case and the plan session', () => {
    const html = evidencePanel(bundle())
    expect(html).toContain('data-evidence-open="qa-test-plan/BCIN-6386/draft.frozen.md"')
    expect(html).toContain('frozen at approval')
    expect(html).toMatch(/TC-19[\s\S]*x in pause mode/)
    expect(html).toContain('data-copy="0bd7e226-a499-40d9-935d-c0879a9b7f33"')
  })
  it('labels the current plan as not frozen and the closest case as not confirmed', () => {
    const html = evidencePanel(bundle({ plan: plan({
      state: 'current', frozen: null, current: { label: 'current plan, not frozen', files: ['qa-test-plan/BCIN-9416/cases/e2e.md'] }, cases: [],
      closest: [{ tc: 'TC-941607', title: 'Replace empty filter', file: 'qa-test-plan/BCIN-9416/cases/r2-T07.md', score: 0.5, label: 'closest by title, not confirmed' }], receipts: [],
    }) }))
    expect(html).toContain('current plan, not frozen')
    expect(html).toContain('data-evidence-open="qa-test-plan/BCIN-9416/cases/e2e.md"')
    expect(html).toMatch(/TC-941607[\s\S]*closest by title, not confirmed/)
    expect(html).toContain('data-evidence-open="qa-test-plan/BCIN-9416/cases/r2-T07.md"')
  })
  it('says none when there is no plan', () => {
    const html = evidencePanel(bundle({ plan: { state: 'none', folder: null, frozen: null, current: null, cases: [], closest: [], receipts: [] } }))
    expect(html).toMatch(/<h3>Plan<\/h3>[\s\S]*?none/i)
  })
})

describe('runs section', () => {
  const html = evidencePanel(bundle())
  const runBlock = (run) => `<details class="evidence-run"${html.split('<details class="evidence-run"').slice(1).find((chunk) => chunk.includes(run))}`

  it('one details per run; a run with the linked issue is open, the others closed', () => {
    expect((html.match(/<details class="evidence-run"/g) ?? []).length).toBe(3)
    expect(runBlock('20261117-1439')).toMatch(/^<details class="evidence-run" open>/)
    expect(runBlock('20261118-0952')).toMatch(/^<details class="evidence-run">/)
  })
  it('lists the run report, issue file, issue audit, case audits and screenshots as buttons', () => {
    const block = runBlock('20261117-1439')
    expect(block).toContain(`data-evidence-open="${RUN}/test-results.md"`)
    expect(block).toContain(`data-evidence-open="${RUN}/findings/issues/I-03.md"`)
    expect(block).toContain(`data-evidence-open="${RUN}/audit/I-03.md"`)
    expect(block).toContain(`data-evidence-open="${RUN}/audit/cases/TC-32.md"`)
    expect(block).toContain(`data-evidence-open="${RUN}/evidence/TC-32-01-copy.png"`)
    expect(block).toContain('Opening &lt;b&gt;by URL&lt;/b&gt; removes')
  })
  it('names excluded items as evidence of a misclassification, not confirmed', () => {
    expect(runBlock('20261117-1439')).toMatch(/X-02[\s\S]*excluded it, not confirmed/)
  })
  it('marks an unread run as older format, not read', () => {
    expect(runBlock('20261027-r2')).toContain('older format, not read')
  })
  it('an unread run with session receipts has no test-results.md yet, it is not an older format', () => {
    const html = evidencePanel(bundle({ runs: [{ ...unreadRun, session: { receipts: [receipt('r9')], laneBrief: null } }] }))
    expect(html).toContain('no test-results.md yet')
    expect(html).toContain('has no test-results.md yet (still running, or stopped before writing it), so it was not read')
    expect(html).not.toContain('older format')
  })
  it('labels closest case audits as not confirmed', () => {
    expect(runBlock('20261118-0952')).toMatch(/TC-07[\s\S]*closest by title, not confirmed/)
  })
  it('says none for a run with nothing to list and when the feature has no run', () => {
    expect(runBlock('20261027-r2')).toMatch(/none/i)
    expect(evidencePanel(bundle({ runs: [] }))).toMatch(/<h3>Runs[^<]*<\/h3>[\s\S]*?none/i)
  })
})

describe('session subsection', () => {
  const html = evidencePanel(bundle())
  it('shows the session id with a Copy button, the model, cost and the lane brief', () => {
    expect(html).toContain('8c1ae057-8daf-4e4a-9f80-3a023d00e929')
    expect(html).toMatch(/<button[^>]*data-copy="8c1ae057-8daf-4e4a-9f80-3a023d00e929"[^>]*>Copy id<\/button>/)
    expect(html).toContain('claude-opus-5-5')
    expect(html).toContain('$99.13')
    expect(html).toContain(`data-evidence-open="${RUN}/work/lane-brief.md"`)
  })
  it('shows the transcript location as text to copy, never as a link or a file to open', () => {
    expect(html).toContain('~/.claude/projects/…/8c1ae057-8daf-4e4a-9f80-3a023d00e929.jsonl')
    expect(html).toContain('data-copy="~/.claude/projects/…/8c1ae057-8daf-4e4a-9f80-3a023d00e929.jsonl"')
    expect(html).not.toMatch(/href="[^"]*\.jsonl"/)
    expect(html).not.toMatch(/data-evidence-open="[^"]*\.jsonl"/)
  })
  it('says none when a run has no receipt and no lane brief, and cost is unknown', () => {
    const noCost = evidencePanel(bundle({ runs: [{ ...linkedRun, session: { receipts: [receipt('abc', { costUsd: null })], laneBrief: null } }] }))
    expect(noCost).toMatch(/cost not recorded/i)
    const block = evidencePanel(bundle({ runs: [otherRun] }))
    expect(block).toMatch(/<h4>Session<\/h4>[\s\S]*?none/i)
  })
})
