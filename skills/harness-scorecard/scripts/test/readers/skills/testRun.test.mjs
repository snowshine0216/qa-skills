import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseRun } from '../../../../../../lib/qa-plans/readRun.mjs'
import { timestamp } from '../../../../../../lib/qa-plans/run-reader/readRuns.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { buildRunRows, modelSlug, normalizeVerdict, shanghaiDate } from '../../../lib/readers/skills/testRun.mjs'

describe('modelSlug', () => {
  it.each([
    ['opus', 'opus'], ['coordinator claude-opus-5-5; lanes haiku/sonnet at low effort', 'claude-opus-5-5'],
    ['grok-4.6', 'grok-4.6'], ['gpt-5.6-sol (codex)', 'gpt-5.6-sol'], ['unavailable', null], ['', null], [undefined, null], ['a person', null],
  ])('%j → %j', (text, slug) => expect(modelSlug(text)).toBe(slug))
})

const READ_AT = '2026-11-14T10:00:00Z'
const golden = readFileSync(new URL('../../fixtures/skill-runs/test-run/test-results.md', import.meta.url), 'utf8')

const candidates = (rows) => golden.replace(/^\| DC-1 \|[^\n]+$/m, rows.map((r) => `| ${r.join(' | ')} |`).join('\n'))

// The run object as `readRunsInWindow` returns it (only the fields the row builder uses).
const runOf = (text, { feature = 'BCIN-8171-web', name = '20261023-1405', status } = {}) => {
  const parsed = parseRun({ text, filePath: 'test-results.md' })
  const time = timestamp(parsed.header.timestamp)
  const runState = status ? { ...parsed.runState, status } : parsed.runState
  return { ...parsed, runState, feature, name, time, startedAt: new Date(time).toISOString(), inProgress: ['running', 'paused'].includes(runState.status), sourcePath: `${feature}/runs/${name}/test-results.md` }
}

describe('normalizeVerdict', () => {
  it.each([
    ['real', 'real'], [' **Real** ', 'real'], ['duplicate', 'duplicate'], ['dup', 'duplicate'],
    ['false-alarm', 'false-alarm'], ['False alarm', 'false-alarm'], ['needs-info', 'needs-info'], ['needs info', 'needs-info'],
    ['', null], [null, null], ['maybe', null],
  ])('%j → %j', (cell, verdict) => {
    expect(normalizeVerdict(cell)).toBe(verdict)
  })
})

describe('shanghaiDate', () => {
  it('dates a run in the owner zone (UTC+8)', () => {
    expect(shanghaiDate(Date.parse('2026-11-03T16:30:00Z'))).toBe('2026-11-04')
    expect(shanghaiDate(Date.parse('2026-11-03T13:45:00Z'))).toBe('2026-11-03')
  })
})

describe('buildRunRows', () => {
  it('emits one finding row per defect candidate with verdict, Jira key, run state and plan key', () => {
    const run = runOf(candidates([['DC-1', 'F1', 'Major', 'real', 'owner reproduced', 'BCIN-9'], ['DC-2', 'F2', 'Minor', 'false-alarm', 'env', ''], ['DC-3', 'F3', 'Minor', '', '', '']]))
    const out = buildRunRows(run, { readAt: READ_AT, hash: 'sha256:abc' })
    expect(out.rows.map((r) => [r.id, r.facts.verdict, r.facts.jiraKey])).toEqual([
      ['run-finding:BCIN-8171-web:20261023-1405:DC-1', 'real', 'BCIN-9'],
      ['run-finding:BCIN-8171-web:20261023-1405:DC-2', 'false-alarm', null],
      ['run-finding:BCIN-8171-web:20261023-1405:DC-3', null, null],
    ])
    expect(out.rows[0]).toMatchObject({
      lane: 'run-finding', date: '2026-10-23', project: 'BCIN', model: null,
      facts: { kind: 'finding', feature: 'BCIN-8171-web', run: '20261023-1405', findingId: 'DC-1', severity: 'Major', runState: 'finished', planKey: 'BCIN-8171', planFolder: 'BCIN-8171-web', inProgress: false },
      source: { kind: 'qa-test-run', ref: 'qa-test-run/BCIN-8171-web/runs/20261023-1405/test-results.md', hash: 'sha256:abc', readAt: READ_AT },
    })
    expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
  })

  it('returns a run note even when the run has no findings, with the same feature, run and date as the rows', () => {
    const out = buildRunRows(runOf(candidates([]), { status: 'paused' }), { readAt: READ_AT, hash: null })
    expect(out.rows).toEqual([])
    expect(out.run).toEqual({ feature: 'BCIN-8171-web', run: '20261023-1405', date: '2026-10-23', planKey: 'BCIN-8171', runState: 'paused' })
  })

  it('emits one run row per run, findings or not, so a tested feature always counts (owner 2026-11-17)', () => {
    const out = buildRunRows(runOf(candidates([]), { status: 'paused' }), { readAt: READ_AT, hash: null })
    expect(out.runRow).toMatchObject({
      id: 'run-finding:BCIN-8171-web:20261023-1405:run', lane: 'run-finding', date: '2026-10-23', project: 'BCIN',
      facts: { kind: 'run', feature: 'BCIN-8171-web', run: '20261023-1405', planKey: 'BCIN-8171', runState: 'paused' },
      source: { kind: 'qa-test-run', ref: 'qa-test-run/BCIN-8171-web/runs/20261023-1405/test-results.md' },
    })
    expect(validateRow(out.runRow).ok).toBe(true)
  })

  it('takes the model dimension from the run header when recorded', () => {
    const text = candidates([['DC-1', 'F1', 'Major', 'real', 'r', '']]).replace('· Tester:', '· Model: opus · Tester:')
    expect(buildRunRows(runOf(text), { readAt: READ_AT, hash: null }).rows[0].model).toBe('opus')
  })

  it('has no plan key when the plan link is not a qa-test-plan folder', () => {
    const text = candidates([]).replace('../../../../qa-test-plan/BCIN-8171-web/test-plan.md', '../../test-plan.md')
    expect(buildRunRows(runOf(text, { feature: 'BCIN-8171' }), { readAt: READ_AT, hash: null }).run.planKey).toBe('BCIN-8171')
  })
})

// Issue files as `readRunIssueFiles` returns them (SPEC-data-accuracy §4.1).
const issueText = (id, { kind = 'product (confirmed)', severity = 'High', jira = null, filing = null, title = `[Area] Title of ${id}` } = {}) =>
  [`# ${id}: ${title}`, '', `- Kind: ${kind}`, `- Severity (proposed): ${severity}`, '- Seen: 3 of 3', '- Cases: TC-32, TC-19',
    `- Audit: [audit/${id}.md](../../audit/${id}.md)`, ...(jira ? [`- Jira: ${jira} (filed 2026-11-16)`] : []), ...(filing ? [`- Filing: ${filing}`] : []), '', '## Summary', 'text'].join('\n')
const issueFile = (id, opts) => ({ id, rel: `findings/issues/${id}.md`, text: issueText(id, opts), hash: `sha256:${id}` })
const PREFIX = 'run-finding:BCIN-8171-web:20261023-1405'
const RUN_REF = 'qa-test-run/BCIN-8171-web/runs/20261023-1405'

describe('buildRunRows with issue files', () => {
  const build = (issueFiles, dcRows = []) => {
    const text = candidates(dcRows)
    return buildRunRows(runOf(text), { readAt: READ_AT, hash: 'sha256:abc', issueFiles })
  }

  it('reads the "- Filing:" decision; a false alarm or by-design issue gets the run verdict false-alarm (SPEC-no-silent-pending §4.3)', () => {
    const out = build([
      issueFile('I-01', { kind: 'product (suspected)', filing: 'not filed: false alarm (the design allows it)' }),
      issueFile('I-02', { kind: 'product (suspected)', filing: 'not filed: by design (spec AC4)' }),
      issueFile('I-03', { kind: 'product (suspected)', filing: 'owner decides (no fresh-session try)' }),
      issueFile('I-04'),
    ])
    const facts = Object.fromEntries(out.rows.map((r) => [r.facts.findingId, r.facts]))
    expect(facts['I-01']).toMatchObject({ filing: { state: 'false-alarm', text: 'the design allows it' }, verdict: 'false-alarm', verdictRaw: 'Filing: not filed: false alarm (the design allows it)' })
    expect(facts['I-02']).toMatchObject({ filing: { state: 'by-design', text: 'spec AC4' }, verdict: 'false-alarm' })
    expect(facts['I-03']).toMatchObject({ filing: { state: 'owner-decides', text: 'no fresh-session try' }, verdict: null })
    expect(facts['I-04'].filing).toBeNull()
  })

  it('a needs-info cell in the Defect candidates table is no decision, so the Filing line still counts', () => {
    const out = build([issueFile('I-01', { filing: 'not filed: false alarm (x)' })], [['DC-1', '[I-01](findings/issues/I-01.md)', 'High', 'needs-info', 'owner', '']])
    expect(out.rows[0].facts.verdict).toBe('false-alarm')
  })

  it('a verdict in the Defect candidates table wins over the Filing line', () => {
    const out = build([issueFile('I-01', { filing: 'not filed: false alarm (x)' })], [['DC-1', '[I-01](findings/issues/I-01.md)', 'High', 'real', 'owner', '']])
    expect(out.rows[0].facts).toMatchObject({ verdict: 'real', filing: { state: 'false-alarm' } })
  })

  it('emits one finding row per product issue file, with the issue facts', () => {
    const out = build([issueFile('I-01'), issueFile('I-02', { kind: 'product (intermittent)', severity: 'Low' })])
    expect(out.rows.map((r) => r.id)).toEqual([`${PREFIX}:I-01`, `${PREFIX}:I-02`])
    expect(out.rows[0]).toMatchObject({
      lane: 'run-finding', date: '2026-10-23', project: 'BCIN', model: null,
      facts: {
        kind: 'finding', feature: 'BCIN-8171-web', run: '20261023-1405', findingId: 'I-01', issueId: 'I-01', title: '[Area] Title of I-01',
        issueKind: 'confirmed', severity: 'High', cases: ['TC-32', 'TC-19'], seen: '3 of 3', verdict: null, jiraKey: null, jiraKeySource: null,
        sourceRef: `${RUN_REF}/findings/issues/I-01.md`, auditRef: `${RUN_REF}/audit/I-01.md`,
        runState: 'finished', inProgress: false, planKey: 'BCIN-8171', planFolder: 'BCIN-8171-web',
      },
      source: { kind: 'qa-test-run', ref: `${RUN_REF}/test-results.md`, hash: 'sha256:abc', readAt: READ_AT },
    })
    expect(out.rows[1].facts).toMatchObject({ issueKind: 'intermittent', severity: 'Low' })
    expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    expect(out.quarantine).toEqual([])
  })

  it('takes the key from the issue file first, then from the filing-table row that links it', () => {
    const out = build(
      [issueFile('I-01', { jira: 'BCIN-10816' }), issueFile('I-02'), issueFile('I-03')],
      [['DC-1', '[I-01](findings/issues/I-01.md)', 'High', '', '', 'BCIN-99'], ['DC-2', '[I-02](findings/issues/I-02.md)', 'Medium', '', '', 'BCIN-10864']],
    )
    expect(out.rows.map((r) => [r.facts.issueId, r.facts.jiraKey, r.facts.jiraKeySource])).toEqual([
      ['I-01', 'BCIN-10816', 'issue-file'], ['I-02', 'BCIN-10864', 'filing-table'], ['I-03', null, null],
    ])
  })

  it('folds a DC row that links an issue into the issue row: no second row, its severity and verdict carried', () => {
    const out = build([issueFile('I-03')], [['DC-1', '[I-03](findings/issues/I-03.md)', 'Major', 'real', 'r', 'BCIN-9']])
    expect(out.rows.map((r) => r.id)).toEqual([`${PREFIX}:I-03`])
    expect(out.rows[0].facts).toMatchObject({ severity: 'Major', verdict: 'real', verdictRaw: 'real', jiraKey: 'BCIN-9', jiraKeySource: 'filing-table' })
  })

  it('keeps a DC row that links no issue file as its own finding', () => {
    const out = build([issueFile('I-01')], [['DC-1', 'F1 free text', 'Major', '', '', 'BCIN-9'], ['DC-2', '[I-07](findings/issues/I-07.md)', 'Minor', '', '', '']])
    expect(out.rows.map((r) => [r.id, r.facts.jiraKey])).toEqual([[`${PREFIX}:I-01`, null], [`${PREFIX}:DC-1`, 'BCIN-9'], [`${PREFIX}:DC-2`, null]])
  })

  it('a non-product issue is not a finding', () => {
    expect(build([issueFile('I-01', { kind: 'environment (blocker)' })]).rows).toEqual([])
  })

  it('quarantines an unparseable or unreadable issue file as RUN_ISSUE_UNREADABLE, and keeps the DC row that links it', () => {
    const files = [{ id: 'I-01', rel: 'findings/issues/I-01.md', text: 'no heading', hash: 'sha256:x' }, { id: 'I-02', rel: 'findings/issues/I-02.md', error: 'OUTSIDE_RUN_DIR' }]
    const out = build(files, [['DC-1', '[I-01](findings/issues/I-01.md)', 'High', '', '', '']])
    expect(out.rows.map((r) => r.id)).toEqual([`${PREFIX}:DC-1`])
    expect(out.quarantine).toEqual([
      { ref: `${RUN_REF}/findings/issues/I-01.md`, reason: 'RUN_ISSUE_UNREADABLE', detail: 'NO_HEADING' },
      { ref: `${RUN_REF}/findings/issues/I-02.md`, reason: 'RUN_ISSUE_UNREADABLE', detail: 'OUTSIDE_RUN_DIR' },
    ])
  })

  it('reads the key only from the Jira column, never from the Reason cell or a run-local id', () => {
    const out = build([issueFile('I-01'), issueFile('I-02'), issueFile('I-03')], [
      ['DC-1', '[I-01](findings/issues/I-01.md)', 'High', 'duplicate', 'duplicate of BCIN-1', ''],
      ['DC-2', '[I-02](findings/issues/I-02.md)', 'High', '', '', 'not filed (see I-03)'],
      ['DC-3', '[I-03](findings/issues/I-03.md)', 'High', '', '', 'TC-05'],
    ])
    expect(out.rows.map((r) => [r.facts.issueId, r.facts.jiraKey])).toEqual([['I-01', null], ['I-02', null], ['I-03', null]])
  })

  it('an issue file whose "- Jira:" line names no key falls back to the filing table', () => {
    const out = build([issueFile('I-01', { jira: 'not filed (see I-03)' })], [['DC-1', '[I-01](findings/issues/I-01.md)', 'High', '', '', 'BCIN-7']])
    expect(out.rows[0].facts).toMatchObject({ jiraKey: 'BCIN-7', jiraKeySource: 'filing-table' })
  })

  it('two DC rows that link one issue fold into it, never one leftover finding', () => {
    const out = build([issueFile('I-01')], [
      ['DC-1', '[I-01](findings/issues/I-01.md)', 'High', 'real', 'r', ''],
      ['DC-2', '[I-01](findings/issues/I-01.md)', 'Low', '', '', 'BCIN-20'],
    ])
    expect(out.rows.map((r) => r.id)).toEqual([`${PREFIX}:I-01`])
    expect(out.rows[0].facts).toMatchObject({ severity: 'High', verdict: 'real', jiraKey: 'BCIN-20', jiraKeySource: 'filing-table' })
    expect(out.warnings).toEqual([])
  })

  it('two DC rows that link one issue with different keys: the first in table order wins and a conflict is noted', () => {
    const out = build([issueFile('I-01')], [
      ['DC-1', '[I-01](findings/issues/I-01.md)', 'High', '', '', 'BCIN-10'],
      ['DC-2', '[I-01](findings/issues/I-01.md)', 'High', '', '', 'BCIN-20'],
    ])
    expect(out.rows.map((r) => [r.id, r.facts.jiraKey])).toEqual([[`${PREFIX}:I-01`, 'BCIN-10']])
    expect(out.warnings).toEqual([{ ref: `${RUN_REF}/findings/issues/I-01.md`, reason: 'RUN_ISSUE_KEY_CONFLICT', detail: 'BCIN-10 (DC-1), BCIN-20 (DC-2)', keys: ['BCIN-10', 'BCIN-20'] }])
  })

  it('two issue files with the same I-xx id give one row and quarantine the other', () => {
    const copy = { ...issueFile('I-02'), rel: 'findings/issues/I-02-copy.md', hash: 'sha256:copy' }
    const out = build([issueFile('I-01'), copy, issueFile('I-02')], [['DC-1', '[I-02](findings/issues/I-02.md)', 'High', '', '', 'BCIN-9']])
    const ids = out.rows.map((r) => r.id)
    expect(ids).toEqual([`${PREFIX}:I-01`, `${PREFIX}:I-02`])
    expect(new Set(ids).size).toBe(ids.length)
    expect(out.rows[1].facts).toMatchObject({ sourceRef: `${RUN_REF}/findings/issues/I-02.md`, jiraKey: 'BCIN-9' })
    expect(out.quarantine).toEqual([{ ref: `${RUN_REF}/findings/issues/I-02-copy.md`, reason: 'RUN_ISSUE_UNREADABLE', detail: 'DUPLICATE_ISSUE_ID' }])
  })

  it('two issue files with the same id and no exact I-xx.md: the first by name is read', () => {
    const a = { ...issueFile('I-02'), rel: 'findings/issues/I-02-a.md' }
    const b = { ...issueFile('I-02'), rel: 'findings/issues/I-02-b.md' }
    const out = build([b, a])
    expect(out.rows.map((r) => r.facts.sourceRef)).toEqual([`${RUN_REF}/findings/issues/I-02-a.md`])
    expect(out.quarantine.map((q) => [q.ref, q.detail])).toEqual([[`${RUN_REF}/findings/issues/I-02-b.md`, 'DUPLICATE_ISSUE_ID']])
  })

  it('drops an audit link that leaves the run folder', () => {
    const file = { ...issueFile('I-01'), text: issueText('I-01').replace('../../audit/I-01.md', '../../../../other/I-01.md') }
    expect(build([file]).rows[0].facts.auditRef).toBeNull()
  })
})
