import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseRun } from '../../../../../../lib/qa-plans/readRun.mjs'
import { timestamp } from '../../../../../../lib/qa-plans/run-reader/readRuns.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { buildRunRows, jiraKeyOf, modelSlug, normalizeVerdict, shanghaiDate } from '../../../lib/readers/skills/testRun.mjs'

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

describe('jiraKeyOf', () => {
  it.each([['BCIN-9', 'BCIN-9'], ['[BCIN-10526](https://example.invalid/browse/BCIN-10526)', 'BCIN-10526'], ['', null], ['pending', null]])('%j → %j', (cell, key) => {
    expect(jiraKeyOf(cell)).toBe(key)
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
