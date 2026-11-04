import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function view() {
  const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>', { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of ['calendar-json-display.js', 'trace/glossary.js', 'trace/format.js', 'trace/record-trace.js']) dom.window.eval(asset(name))
  const host = dom.window.document.getElementById('host')
  return { api: dom.window.qaRecordTrace, render: markup => { host.innerHTML = markup; return host } }
}
const SITE = 'strategyagile.atlassian.net'
const JQL = 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC'
const jira = (overrides = {}) => ({ found: true, eventId: `rtt:${SITE}:481966:comment:1070944`,
  issue: { id: '481966', key: 'BCIN-10526', url: `https://${SITE}/browse/BCIN-10526`, status: 'Done', labels: ['ai-filed', 'ai-fix-confirmation'] },
  clock: { kind: 'comment', id: '1070944', created: '2026-10-30T20:36:51.704-0400' },
  comment: { id: '1070944', created: '2026-10-30T20:36:51.704-0400', updated: '2026-10-30T20:36:51.704-0400', edited: false,
    text: 'Hi — validation completed.\nResult:  Verified fixed on u6btx.', matchedLine: 'Result:  Verified fixed on u6btx.', truncated: false },
  outcome: { value: 'pass', from: 'label', label: 'ai-fix-confirmation' },
  decision: { rule: 'fix-comment', fixComments: 1, verifyComments: 0 },
  labelChanges: [{ id: '3702535', created: '2026-10-30T20:36:56.442-0400', added: ['ai-fix-confirmation'], removed: [], clock: false }],
  query: { sourceId: 'ai-verify-pass', jql: JQL },
  read: { comments: { status: 'complete', terminalReached: true, count: 7 }, history: { status: 'complete', terminalReached: true, count: 26 } },
  evidence: { sourceId: 'jira-rtt:371', path: 'output/qa-progress/dashboard/rtt/evidence/371.json', sha256: '371' }, ...overrides })

describe('qaRecordTrace.jiraHtml (one RTT event read back from Jira evidence)', () => {
  it('links the issue, names the fix comment chosen as the clock and highlights the matched line', () => {
    const host = view().render(view().api.jiraHtml(jira()))
    expect(host.querySelector('a.trace-issue').href).toBe(`https://${SITE}/browse/BCIN-10526`)
    expect(host.textContent).toContain('Event time: comment 1070944 · 10-31 08:36:51 (Asia/Shanghai)')
    expect(host.textContent).toContain('Rule: the newest “Verified fixed” comment is the verification time (D5).')
    expect(host.querySelector('.trace-matched mark').textContent).toBe('Result:  Verified fixed on u6btx.')
    const full = host.querySelector('details.trace-comment-full')
    expect(full.open).toBe(false)
    expect(full.querySelector('summary').textContent).toBe('Full comment')
    expect(full.textContent).toContain('Hi — validation completed.')
    expect(host.textContent).toContain('Outcome: Passed, from the label ai-fix-confirmation')
    expect(host.textContent).toContain('1 “Verified fixed” comment · 0 ai-verify comments · 7 comments read (complete) · 26 changelog entries read (complete)')
  })

  it('lists label changes with the clock entry marked, and the JQL with a copy button', () => {
    const labelClock = jira({ clock: { kind: 'changelog', id: '3702535', created: '2026-10-30T20:36:56.442-0400' }, comment: null,
      decision: { rule: 'label-history', fixComments: 0, verifyComments: 0 },
      labelChanges: [{ id: '3702535', created: '2026-10-30T20:36:56.442-0400', added: ['ai-fix-confirmation'], removed: [], clock: true }] })
    const host = view().render(view().api.jiraHtml(labelClock))
    expect(host.textContent).toContain('Event time: changelog entry 3702535 · 10-31 08:36:56 (Asia/Shanghai)')
    expect(host.textContent).toContain('Rule: no “Verified fixed” comment, so the changelog entry that added the label is the verification time (D1).')
    expect(host.querySelector('.trace-label-changes li.trace-clock').textContent).toContain('added ai-fix-confirmation · used as the event time')
    expect(host.querySelector('button[data-copy]').dataset.copy).toBe(JQL)
    expect(host.textContent).toContain('Found by ai-verify-pass')
  })

  it('names an ai-verify line as both clock and outcome, and warns about edited or truncated comments', () => {
    const verify = jira({ outcome: { value: 'failed', from: 'comment', line: 'ai-verify: failed regression-found', code: 'regression-found' },
      decision: { rule: 'ai-verify', fixComments: 0, verifyComments: 1 },
      comment: { ...jira().comment, edited: true, truncated: true, matchedLine: 'ai-verify: failed regression-found', text: 'ai-verify: failed regression-found' },
      read: { comments: { status: 'partial', terminalReached: false, count: 2 }, history: { status: 'complete', terminalReached: true, count: 1 } } })
    const text = view().render(view().api.jiraHtml(verify)).textContent
    expect(text).toContain('Rule: the newest ai-verify: comment sets the verification time and outcome.')
    expect(text).toContain('Outcome: Failed · regression-found, from the comment line')
    expect(text).toContain('This comment was edited after it was posted.')
    expect(text).toContain('Comment shortened to its first 2,000 characters.')
    expect(text).toContain('2 comments read (partial, did not reach the end)')
  })

  it('says plainly when the issue is not in the evidence', () => {
    expect(view().render(view().api.jiraHtml({ found: false, reason: 'ISSUE_NOT_IN_EVIDENCE' })).textContent)
      .toContain('This issue is not in the sealed Jira evidence for its source, so its comments and changelog cannot be shown.')
  })
})

describe('qaRecordTrace.recordHtml (raw versus effective value and corrections)', () => {
  it('shows raw and effective values and each correction', () => {
    const record = { rawValue: 'ai-verify-pass', effectiveValue: 'ai-verify-blocked', history: [
      { action: 'correct', value: 'ai-verify-blocked', reason: 'Env was down', committedAt: '2026-10-28T02:00:00Z', revision: 3 }] }
    const host = view().render(view().api.recordHtml(record))
    expect(host.textContent).toContain('Raw value from the source: Passed · Effective value: Blocked (corrected)')
    expect(host.querySelector('.trace-corrections li').textContent).toBe('10-28 10:00:00 · set to Blocked · “Env was down”')
  })

  it('says when no correction exists', () => {
    expect(view().render(view().api.recordHtml({ rawValue: 'pass', effectiveValue: 'pass', history: [] })).textContent)
      .toContain('Raw value from the source: Passed · Effective value: Passed · no owner corrections')
  })
})

describe('qaRecordTrace.cellHtml (what the table knows before anything is fetched)', () => {
  it('explains an RTT row: why it is or is not counted, every gap in words, and where the fetched trace goes', () => {
    const row = { area: 'RTT', key: 'BCIN-1', included: 'Not counted · superseded by a later verification', trace: { kind: 'rtt',
      eventId: `rtt:${SITE}:1:comment:9`, sourceId: 'jira-rtt:371', recordId: 'r-1', selection: 'superseded', site: SITE,
      gaps: [{ code: 'verification-comment-edited' }] } }
    const host = view().render(view().api.cellHtml(row))
    const details = host.querySelector('details.record-trace')
    expect(details.dataset.eventId).toBe(`rtt:${SITE}:1:comment:9`)
    expect(details.dataset.sourceId).toBe('jira-rtt:371')
    expect(details.dataset.recordId).toBe('r-1')
    expect(host.textContent).toContain('Not counted: a later verification of the same issue replaces it.')
    expect(host.textContent).toContain('The chosen verification comment was edited after it was posted, so its time is not trusted.')
    expect(host.querySelector('[data-trace-slot="jira"]')).not.toBeNull()
    expect(host.querySelector('[data-trace-slot="record"]')).not.toBeNull()
  })

  it('explains a PR row with its GitHub link, suggestion and confirmation state', () => {
    const row = { area: 'PR', key: 'o/r#7', included: 'Awaiting owner confirmation', trace: { kind: 'pr', recordId: 'pr:7',
      url: 'https://github.com/o/r/pull/7', suggested: 'ai-fix', confirmation: 'none', readState: 'ok', gaps: [] } }
    const host = view().render(view().api.cellHtml(row))
    expect(host.querySelector('a.trace-issue').href).toBe('https://github.com/o/r/pull/7')
    expect(host.textContent).toContain('Suggested: AI fix (from the automation-PR rules) · Owner confirmation: none recorded')
    expect(host.textContent).toContain('Not counted until the owner confirms the kind of change.')
    expect(host.querySelector('[data-trace-slot="jira"]')).toBeNull()
  })

  it('explains an attribution row with its Jira link and AI signals', () => {
    const row = { area: 'Attribution', key: 'BCIN-9', included: 'Not counted · no AI signal', trace: { kind: 'attribution',
      url: `https://${SITE}/browse/BCIN-9`, labels: ['ai-filed'], gaps: [] } }
    const host = view().render(view().api.cellHtml(row))
    expect(host.querySelector('a.trace-issue').href).toBe(`https://${SITE}/browse/BCIN-9`)
    expect(host.textContent).toContain('Labels: ai-filed')
  })
})
