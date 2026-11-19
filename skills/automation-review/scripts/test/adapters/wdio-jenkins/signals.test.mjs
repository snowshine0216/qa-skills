import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extract } from '../../../lib/adapters/wdio-jenkins/extract.mjs'
import { SIGNAL_IDS, indexConsole, retryConsistency, signalsFor, withSignals } from '../../../lib/adapters/wdio-jenkins/signals.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'parse', 'fixtures')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const CONTEXT = Object.freeze({ runId: 'reporteditor:2026-11-18', profile: { id: 'reporteditor', testRepo: { specRoot: 'tests/wdio' } } })
const raw = (job, number, consoleText) => ({
  job, source: 'ReportEditor', parent: null,
  build: { number, url: `http://jenkins.test:8080/job/${job}/${number}/`, timestamp: Date.parse('2026-11-17T22:50:00Z'), result: 'FAILURE' },
  consolePath: `evidence/_consoles/${job}_${number}.txt`, consoleText, consoleError: null,
})
const ids = (signals) => signals.map((s) => s.id)
const byId = (signals, id) => signals.find((s) => s.id === id)

describe('signalsFor on committed fixtures', () => {
  it('DerivedElements #23 BCIN-152_01 → element-not-found + assertion-data + retry-consistent', () => {
    const text = fixture('derivedElements-23.console.txt')
    const kase = extract(raw('LibraryWeb_Report_DerivedElements', 23, text), CONTEXT).find((c) => c.tcId === 'BCIN-152_01')
    const signals = signalsFor(kase, text)
    expect(ids(signals)).toEqual(['element-not-found', 'assertion-data', 'retry-consistent'])
    expect(byId(signals, 'assertion-data').evidence).toBe('console:L111')
    expect(byId(signals, 'element-not-found').evidence).toBe('console:L114')
    expect(byId(signals, 'retry-consistent').evidence).toBe('console:L109')
  })

  it('ReportFilter_Transitions #24 BCIN-9416_13 → worker-crash on the FATAL line of its own span', () => {
    const text = fixture('reportFilterTransitions-24.console.txt')
    const cases = extract(raw('LibraryWeb_Report_ReportFilter_Transitions', 24, text), CONTEXT)
    const tc13 = cases.find((c) => c.tcId === 'BCIN-9416_13')
    const signals = signalsFor(tc13, text)
    expect(byId(signals, 'worker-crash')).toEqual({ id: 'worker-crash', evidence: 'console:L212' })
    expect(ids(signals)).toContain('retry-consistent')
    expect(ids(signals)).not.toContain('element-not-found')
  })

  it('ReportFilter_Transitions #24 BCIN-9416_06 → element-not-found from its live lines', () => {
    const text = fixture('reportFilterTransitions-24.console.txt')
    const tc06 = extract(raw('LibraryWeb_Report_ReportFilter_Transitions', 24, text), CONTEXT).find((c) => c.tcId === 'BCIN-9416_06')
    const signals = signalsFor(tc06, text)
    expect(byId(signals, 'element-not-found').evidence).toBe('console:L65')
    expect(ids(signals)).not.toContain('worker-crash')
  })

  it('Menubar #1031 → element-not-found (still not clickable); snapshotsBlade #781 → screenshot-mismatch', () => {
    const menubar = fixture('menubar-1031.console.txt')
    const m = extract(raw('Menubar', 1031, menubar), CONTEXT)[0]
    expect(ids(signalsFor(m, menubar))).toContain('element-not-found')
    const blade = fixture('snapshotsBlade-781.console.txt')
    const b = extract(raw('SnapshotsBlade', 781, blade), CONTEXT)[0]
    expect(byId(signalsFor(b, blade), 'screenshot-mismatch').evidence).toBe('console:L32')
  })

  it('withSignals returns new cases and leaves the input untouched', () => {
    const text = fixture('derivedElements-23.console.txt')
    const cases = extract(raw('LibraryWeb_Report_DerivedElements', 23, text), CONTEXT)
    const out = withSignals(cases, text)
    expect(cases.every((c) => c.signals.length === 0)).toBe(true)
    expect(out.every((c) => c.signals.length > 0)).toBe(true)
    expect(out[0]).not.toBe(cases[0])
  })
})

// A one-TC console with a Failed Detail entry whose messages are `messages` (one per attempt).
const detailConsole = (messages, extra = []) => [
  ...extra,
  '------------------------------ Failed Detail ------------------------------',
  'specs/a/b.spec.js(1 failed)',
  '  [TC1_01] does a thing:',
  ...messages.flatMap((m, i) => [`    ✗ run_${i + 1}`, `      - Failed:${m}`]),
].join('\n')

const tcCase = (messages, baseUrl = 'https://lib.example.test/MicroStrategyLibrary/') => ({
  tcId: 'TC1_01', job: 'J', baseUrl: { value: baseUrl, source: 'console:L1' },
  attempts: messages.map((m, i) => ({ n: i + 1, outcome: 'failed', message: m })),
})

describe('signal table (one Failed Detail message each)', () => {
  it.each([
    ['invalid-selector', 'Error: ".//div[" is not a valid selector'],
    ['element-not-found', "Error: Can't call click on element with selector \"#x\" because element wasn't found"],
    ['element-not-found', 'Error: element ("#x") still not displayed after 5000ms'],
    ['element-not-found', 'Error: element ("#x") still not existing after 5000ms'],
    ['element-not-found', 'Error: element ("#x") still not enabled after 5000ms'],
    ['stale-element', 'stale element reference: stale element not found'],
    ['error-dialog', 'ERROR: Unexpected error dialog has been triggered: x'],
    ['error-dialog', 'ERROR: Unexpected error dialogue has been triggered: x'],
    ['screenshot-mismatch', 'Screenshot "TC1 - a" doesn\'t match the baseline. Visit http://s.test/x for details'],
    ['assertion-data', 'Expected the grid to have Books, instead we have Music'],
    ['assertion-data', 'The Item Category should contain exactly one Books'],
    ['assertion-data', "Expected 'Books' to equal 'Music'."],
    ['assertion-data', 'expect(received).toEqual(expected)'],
    ['type-error', "TypeError: Cannot read properties of undefined (reading 'x')"],
    ['timeout', 'Error: waitUntil condition timed out after 30000ms'],
    ['timeout', 'Error: Timeout of 60000ms exceeded.'],
  ])('%s ← %s', (id, message) => {
    const text = detailConsole([message])
    expect(ids(signalsFor(tcCase([message]), text))).toContain(id)
  })

  it('a git "# timeout=10" line is not a timeout', () => {
    const text = detailConsole(['boom'], [' > git fetch origin # timeout=10'])
    expect(ids(signalsFor({ ...tcCase(['boom']), tcId: 'J#job' }, text))).not.toContain('timeout')
  })

  it('a line outside the case\'s own entry does not count', () => {
    const text = detailConsole(['boom'], ['TypeError: from another test'])
    expect(ids(signalsFor(tcCase(['boom']), text))).not.toContain('type-error')
  })
})

describe('api-5xx (DiagTrace request lines only)', () => {
  const live = (status) => [
    '[0-1] 👉👇 [TC1_01] does a thing',
    '[0-1] [DiagTrace] Failed requests:',
    `[0-1]   ? https://lib.example.test/MicroStrategyLibrary/api/model/reports/AB → ${status}`,
    '[0-1] [DiagTrace] signal=inconclusive confidence=low',
    '[0-1] 👉❌ [TC1_01] does a thing',
  ].join('\n')

  it('a 503 request under a DiagTrace header fires', () => {
    expect(byId(signalsFor(tcCase(['x']), live(503)), 'api-5xx')).toEqual({ id: 'api-5xx', evidence: 'console:L3' })
  })

  it('a 404 request does not fire; a bare 500 outside DiagTrace does not fire', () => {
    expect(ids(signalsFor(tcCase(['x']), live(404)))).not.toContain('api-5xx')
    const bare = ['[0-1] 👉👇 [TC1_01] does a thing', '[0-1] server said 500 → 500', '[0-1] 👉❌ [TC1_01] does a thing'].join('\n')
    expect(ids(signalsFor(tcCase(['x']), bare))).not.toContain('api-5xx')
  })
})

// Owner 2026-11-18 (T6 follow-up, option b): real consoles name an IP:port or no host at all, so the
// codes count on the case's own lines whatever the host; R-ENV-NETWORK's guards (consistent retries, no
// data/screenshot signal) keep false hits out. Package-registry hosts are install noise, not the product.
describe('network (connection error codes on the case lines)', () => {
  it.each([
    ['the baseUrl host', 'Error: getaddrinfo ENOTFOUND lib.example.test'],
    ['an IP and port (real console shape)', 'Error: connect ECONNREFUSED 10.23.48.144:443'],
    ['a bare error code (real console shape)', "error properties: Object({ code: 'ECONNREFUSED' })"],
    ['an AggregateError (real console shape)', 'AggregateError [ETIMEDOUT]:'],
  ])('fires on %s', (_, line) => {
    expect(ids(signalsFor(tcCase([line]), detailConsole([line])))).toContain('network')
  })

  it('does not fire for a package registry host', () => {
    const line = 'Error: getaddrinfo ENOTFOUND registry.npmjs.org'
    expect(ids(signalsFor(tcCase([line]), detailConsole([line])))).not.toContain('network')
  })
})

describe('job-level cases read the whole console', () => {
  const jobCase = (job = 'Parent') => ({ tcId: `${job}#job`, job, baseUrl: { unresolved: 'x' }, attempts: [] })

  it('trigger-failed and multijob-parent on a MultiJob parent', () => {
    const text = ['Build ChildA #12 completed: FAILURE', 'Failed to trigger build of ChildB'].join('\n')
    const signals = signalsFor(jobCase(), text)
    expect(byId(signals, 'multijob-parent')).toEqual({ id: 'multijob-parent', evidence: 'console:L1' })
    expect(byId(signals, 'trigger-failed')).toEqual({ id: 'trigger-failed', evidence: 'console:L2' })
  })

  it('no multijob-parent when every child passed', () => {
    expect(ids(signalsFor(jobCase(), 'Build ChildA #12 completed: SUCCESS'))).not.toContain('multijob-parent')
  })

  it('npm-install-failed on an install error, not on an npm run lifecycle failure', () => {
    expect(ids(signalsFor(jobCase(), 'npm ERR! code E404\nnpm ERR! 404 Not Found'))).toContain('npm-install-failed')
    expect(ids(signalsFor(jobCase(), 'npm ERR! code ELIFECYCLE\nnpm ERR! errno 1'))).not.toContain('npm-install-failed')
  })

  it('worker-crash on a FATAL ERROR line', () => {
    expect(ids(signalsFor(jobCase(), '[0-1] FATAL ERROR: heap out of memory'))).toContain('worker-crash')
  })

  it('an unreadable console (null) gives only retry-single', () => {
    expect(signalsFor(jobCase(), null)).toEqual([{ id: 'retry-single', evidence: 'attempts' }])
  })
})

describe('retryConsistency', () => {
  const att = (...messages) => messages.map((m, i) => ({ n: i + 1, outcome: m === null ? 'passed' : 'failed', message: m ?? '' }))
  it.each([
    [att('a 1', 'A 2', 'a  3'), 'consistent'],
    [att('a', 'b'), 'flaky'],
    [att('a', null), 'flaky'],
    [att('a'), 'single'],
    [[], 'single'],
  ])('%j → %s', (attempts, expected) => {
    expect(retryConsistency(attempts)).toBe(expected)
  })
})

describe('signal ids', () => {
  it('lists every signal once, retry ids last', () => {
    expect(new Set(SIGNAL_IDS).size).toBe(SIGNAL_IDS.length)
    expect(SIGNAL_IDS.slice(-3)).toEqual(['retry-consistent', 'retry-flaky', 'retry-single'])
  })

  it('indexConsole is reusable across cases of one console', () => {
    const text = detailConsole(['TypeError: x'])
    const index = indexConsole(text)
    expect(signalsFor(tcCase(['TypeError: x']), text, index)).toEqual(signalsFor(tcCase(['TypeError: x']), text))
  })
})
