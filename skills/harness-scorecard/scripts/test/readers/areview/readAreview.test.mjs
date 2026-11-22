// readAreview (SPEC-scorecard-areview §1): automation-review run folders + registry → pipeline-tc
// rows with origin 'areview'. Real temp data roots built from the qa-review golden example run.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readAreview } from '../../../lib/readers/areview/index.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { METRIC_FUNCTIONS } from '../../../lib/metrics/index.mjs'
import { areviewRowId } from '../../../../../automation-review/scripts/lib/outcomes/openCalls.mjs'
import { CASE, RUN, clearance, handRecord, makeRoot, registryFile, runDir, stamp, withExampleRun, writeJson, writeLines } from './fixtureRoot.mjs'

const READ_AT = '2026-11-23T00:00:00Z'
const handFile = (root, caseId) => join(runDir(root), 'hand', `${caseId.replace(/[^A-Za-z0-9_.-]/g, '_')}.json`)
const rowOf = (out, caseId) => out.rows.find((r) => r.facts.caseId === caseId)

describe('readAreview over the example run', () => {
  let root

  beforeEach(() => { root = withExampleRun(makeRoot()) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('one valid pipeline-tc row per summary case, id as automation-review computes it', () => {
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.quarantine).toEqual([])
    expect(out.rows).toHaveLength(4)
    out.rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(out.rows.map((r) => r.id)).toContain('pipeline-tc:areview:afternoon:2026-11-20:LibraryHomePage_WDIO:TC99187_04')
    out.rows.forEach((row) => expect(row.id).toBe(areviewRowId({ runId: RUN, job: row.job, tcId: row.facts.tc })))
  })

  it('facts: triage, origin, the Grok keys with the same meaning, decision facts and completeness', () => {
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    const prod = rowOf(out, CASE.prod)
    expect(prod).toMatchObject({
      lane: 'pipeline-tc', date: '2026-11-20', job: 'LibraryHomePage_WDIO', project: null, model: null,
      source: { kind: 'areview-case', ref: 'output/automation-review/afternoon/2026-11-20/cases/afternoon_2026-11-20_wdio-jenkins_LibraryHomePage_WDIO_TC99187_04.json#c1', readAt: READ_AT },
    })
    expect(prod.source.hash).toMatch(/^sha256:/)
    expect(prod.facts).toMatchObject({
      origin: 'areview', tc: 'TC99187_04', triage: 'possible-prod', hand: null, fallbackReason: null, handTo: 'qa-test', build: 812,
      jiraKeys: [], known: false, inSummary: true, runId: RUN, card: 'c1', knownRef: null,
      decidedBy: 'llm', rule: null, versions: { pack: '1a2b3c4d', judge: '5e6f7a8b', synth: '9c0d1e2f', model: 'claude-opus' },
      visualComplete: null, clearance: null,
    })
    expect(typeof prod.facts.fieldsComplete).toBe('boolean')
    expect(rowOf(out, CASE.known).facts).toMatchObject({ triage: 'known', knownRef: 'BCIN-10526', decidedBy: 'rule', rule: 'R-KNOWN' })
    expect(rowOf(out, CASE.job).facts).toMatchObject({ triage: 'not-assessed', fieldsComplete: false })
  })

  it('no secret value or secret field reaches a row (the example cases carry a password)', () => {
    const raw = readFileSync(join(runDir(root), 'cases', 'afternoon_2026-11-20_wdio-jenkins_LibraryHomePage_WDIO_TC99187_04.json'), 'utf8')
    expect(raw).toContain('dummy-pass')
    const text = JSON.stringify(readAreview({ dataRoot: root, readAt: READ_AT }))
    expect(text).not.toContain('dummy-pass')
    expect(text).not.toMatch(/"(password|ciPassword|webServerPassword|secret)"/)
  })

  it('a case whose password is not marked secret is quarantined, never published', () => {
    const path = join(runDir(root), 'cases', 'afternoon_2026-11-20_wdio-jenkins_LibraryHomePage_WDIO_TC99187_04.json')
    const kase = JSON.parse(readFileSync(path, 'utf8'))
    writeJson(path, { ...kase, account: { ...kase.account, password: { value: 'leaky-pass', source: 'console:L41' } } })
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(JSON.stringify(out)).not.toContain('leaky-pass')
    expect(out.quarantine).toEqual([expect.objectContaining({ reason: 'INVALID_CASE', detail: expect.stringContaining('account.password') })])
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ triage: 'possible-prod', fieldsComplete: null, decidedBy: 'llm', versions: null })
  })

  it('an invalid summary quarantines the run with the validator\'s first error and yields no rows', () => {
    const path = join(runDir(root), 'review-summary.json')
    writeJson(path, { ...JSON.parse(readFileSync(path, 'utf8')), counts: { overall: 99, passed: 0, failed: 0, unstable: 0, notAssessed: 0, running: 0 } })
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.quarantine).toEqual([{ ref: 'output/automation-review/afternoon/2026-11-20/review-summary.json', reason: 'INVALID_SUMMARY', detail: expect.any(String), kind: 'summary' }])
    expect(out.receipts.find((r) => r.sourceId === 'areview-summary')).toMatchObject({ status: 'partial', quarantined: [expect.objectContaining({ reason: 'INVALID_SUMMARY' })] })
  })

  it('a summary that is not JSON is quarantined too', () => {
    writeJson(join(runDir(root), 'review-summary.json'), '{ nope')
    expect(readAreview({ dataRoot: root, readAt: READ_AT }).quarantine).toEqual([expect.objectContaining({ reason: 'NOT_JSON', kind: 'summary' })])
  })

  it('a run folder without a summary is not rendered yet: no rows, no quarantine, counted in notes', () => {
    rmSync(join(runDir(root), 'review-summary.json'))
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out).toMatchObject({ rows: [], quarantine: [] })
    expect(out.notes.notRendered).toBe(1)
  })
})

describe('readAreview: hand results', () => {
  let root

  beforeEach(() => { root = withExampleRun(makeRoot()) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('own verdicts normalized like Grok, siblings inherited, manifest / agent folders / secrets skipped', () => {
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'FAIL PRODUCT', { class: 'PRODUCT', jira: 'BCIN-9999', siblings: [CASE.script] }))
    writeJson(join(runDir(root), 'hand', 'manifest.json'), { kind: 'SpawnManifest' })
    writeJson(join(runDir(root), 'hand', 'afternoon_2026-11-20_x', 'output.json'), { verdict: 'PASS' })
    writeJson(join(runDir(root), 'hand', 'secrets', 'login.json'), { password: 'hand-secret-pass' })
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.quarantine).toEqual([])
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ hand: 'product', handVerdict: 'FAIL PRODUCT', handAt: '2026-11-21', inherited: false, jiraKeys: ['BCIN-9999'] })
    expect(rowOf(out, CASE.script).facts).toMatchObject({ hand: 'product', inherited: true })
    expect(JSON.stringify(out)).not.toContain('hand-secret-pass')
  })

  // automation-review hand batches (2026-11-22): the retry and batch spawn manifests are not results either.
  it('skips every hand spawn manifest: manifest.json, manifest-retry.json, manifest-batch-<n>.json, manifest-batch-<n>-retry.json', () => {
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'PASS'))
    for (const name of ['manifest.json', 'manifest-retry.json', 'manifest-batch-2.json', 'manifest-batch-12-retry.json']) {
      writeJson(join(runDir(root), 'hand', name), { kind: 'HandManifest', requests: [] })
    }
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.quarantine).toEqual([])
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ handVerdict: 'PASS' })
  })

  it('an own verdict beats an inherited one; BLOCKED and INCONCLUSIVE are fallbacks with a reason', () => {
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'BLOCKED (owner stop)', { siblings: [CASE.script] }))
    writeJson(handFile(root, CASE.script), handRecord(CASE.script, 'INCONCLUSIVE (no output)', { when: '2026-11-20' }))
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ hand: 'fallback', fallbackReason: 'owner-stop' })
    expect(rowOf(out, CASE.script).facts).toMatchObject({ hand: 'fallback', fallbackReason: 'inconclusive', inherited: false })
  })

  it('a hand file that is not a final HandResult is quarantined with the first error', () => {
    writeJson(handFile(root, CASE.prod), { ...handRecord(CASE.prod, 'PASS'), kind: 'HandOutput' })
    writeJson(handFile(root, CASE.script), handRecord(CASE.script, 'MAYBE'))
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.quarantine.map((q) => [q.reason, q.kind])).toEqual([['INVALID_HAND_RESULT', 'hand'], ['INVALID_HAND_RESULT', 'hand']])
    expect(out.quarantine[0].detail).toMatch(/HandResult|verdict/)
    expect(out.receipts.find((r) => r.sourceId === 'areview-hand')).toMatchObject({ status: 'partial', itemsRead: 2 })
  })

  it('a run still awaiting the hand check holds agent outputs, not results: its hand files are skipped', () => {
    writeJson(join(runDir(root), 'run.json'), { apiVersion: 'automation-review/v1', runId: RUN, state: 'awaiting-hand' })
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'PASS'))
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.prod).facts.hand).toBeNull()
    expect(out.notes.awaitingHand).toBe(1)
  })
})

describe('readAreview: person-recorded hand verdicts (outcome add, T21 step 0)', () => {
  let root
  const person = (caseId, verdict, when, over = {}) => ({
    apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: caseId.slice(RUN.length + 1), settles: caseId, event: 'hand-verdict',
    value: { verdict, when }, observedAt: `${when}T09:00:00Z`, source: { kind: 'person', ref: 'outcome add' }, ...over,
  })
  const executorEvent = (caseId, verdict) => ({ ...person(caseId, verdict, '2026-11-21'), source: { kind: 'hand-check', ref: `${RUN} hand/x.json` } })

  beforeEach(() => { root = withExampleRun(makeRoot()) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('a person verdict on a call with no hand file settles the row; there is no executor verdict', () => {
    writeLines(registryFile(root, 'outcomes.jsonl'), [person(CASE.prod, 'FAIL PRODUCT', '2026-11-21')])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.prod).facts).toMatchObject({
      hand: 'product', handVerdict: 'FAIL PRODUCT', handAt: '2026-11-21', inherited: false, handBy: 'person', executorHand: null,
    })
    expect(rowOf(out, CASE.script).facts).toMatchObject({ hand: null, handBy: null, executorHand: null })
    expect(out.warnings).toEqual([])
  })

  it('the executor\'s hand file stays its own record next to a later person verdict that settles the row', () => {
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'INCONCLUSIVE (no output)', { when: '2026-11-21' }))
    writeLines(registryFile(root, 'outcomes.jsonl'), [executorEvent(CASE.prod, 'INCONCLUSIVE (no output)'), person(CASE.prod, 'PASS', '2026-11-22')])
    const facts = rowOf(readAreview({ dataRoot: root, readAt: READ_AT }), CASE.prod).facts
    expect(facts).toMatchObject({ hand: 'hand-pass', handVerdict: 'PASS', handBy: 'person' })
    expect(facts.executorHand).toMatchObject({ hand: 'fallback', handVerdict: 'INCONCLUSIVE (no output)', fallbackReason: 'inconclusive', runId: RUN })
  })

  it('a hand-check event duplicating a hand file is counted once; a BLOCKED event without a file is an executor verdict', () => {
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'PASS'))
    writeLines(registryFile(root, 'outcomes.jsonl'), [executorEvent(CASE.prod, 'PASS'), executorEvent(CASE.script, 'BLOCKED (unresolved account)')])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ hand: 'hand-pass', handVerdict: 'PASS', handBy: 'hand-check', executorHand: { hand: 'hand-pass', runId: RUN } })
    expect(rowOf(out, CASE.script).facts).toMatchObject({
      hand: 'fallback', handVerdict: 'BLOCKED (unresolved account)', handBy: 'hand-check',
      executorHand: { hand: 'fallback', handVerdict: 'BLOCKED (unresolved account)', runId: RUN },
    })
    const ctx = { sources: new Map(out.receipts.map((r) => [r.sourceId, { status: r.status }])), asOf: '2026-11-23' }
    expect(METRIC_FUNCTIONS['areviewhand.conclusive'](out.rows, ctx)).toMatchObject({ k: 1, n: 2, pending: 0 })
    expect(METRIC_FUNCTIONS['areviewhand.blocked-by-scope'](out.rows, ctx)).toMatchObject({ k: 0, n: 2 })
  })

  it('a hand file wins over a differing event on its call, and a file\'s inherited sibling is covered too', () => {
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'PASS', { siblings: [CASE.script] }))
    writeLines(registryFile(root, 'outcomes.jsonl'), [executorEvent(CASE.prod, 'INCONCLUSIVE (no output)'), executorEvent(CASE.script, 'INCONCLUSIVE (no output)')])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ handVerdict: 'PASS', inherited: false })
    expect(rowOf(out, CASE.script).facts).toMatchObject({ handVerdict: 'PASS', inherited: true })
  })

  it('an inherited BLOCKED event (no file) follows the precedence: the call\'s own event beats it', () => {
    const inherited = (caseId, verdict) => ({ ...executorEvent(caseId, verdict), value: { verdict, when: '2026-11-21', inherited: true, representative: CASE.known } })
    writeLines(registryFile(root, 'outcomes.jsonl'), [inherited(CASE.script, 'BLOCKED (unresolved openUrl)'), executorEvent(CASE.script, 'INCONCLUSIVE (scope violation)'), inherited(CASE.prod, 'BLOCKED (unresolved openUrl)')])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.script).facts).toMatchObject({ handVerdict: 'INCONCLUSIVE (scope violation)', inherited: false, handBy: 'hand-check' })
    expect(rowOf(out, CASE.prod).facts).toMatchObject({ handVerdict: 'BLOCKED (unresolved openUrl)', inherited: true, executorHand: { runId: RUN } })
  })

  it('a person verdict still settles over an older event-only executor verdict, which stays the executor record', () => {
    writeLines(registryFile(root, 'outcomes.jsonl'), [executorEvent(CASE.script, 'BLOCKED (unresolved account)'), person(CASE.script, 'FAIL PRODUCT', '2026-11-22')])
    const facts = rowOf(readAreview({ dataRoot: root, readAt: READ_AT }), CASE.script).facts
    expect(facts).toMatchObject({ hand: 'product', handBy: 'person', executorHand: { handVerdict: 'BLOCKED (unresolved account)' } })
  })

  it('a person verdict naming no call is a HAND_WITHOUT_CALL warning of the areview-hand receipt', () => {
    const ghost = 'afternoon:2026-11-25:wdio-jenkins:LibraryHomePage_WDIO:TC99187_04'
    writeLines(registryFile(root, 'outcomes.jsonl'), [person(ghost, 'PASS', '2026-11-25')])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.receipts.find((r) => r.sourceId === 'areview-hand').warnings).toEqual([
      { ref: 'output/automation-review/registry/outcomes.jsonl#L1', reason: 'HAND_WITHOUT_CALL', detail: ghost },
    ])
  })
})

describe('readAreview: registry files and receipts', () => {
  let root

  beforeEach(() => { root = withExampleRun(makeRoot()) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('clearance facts come from outcomes.jsonl; an invalid line is quarantined with its line number', () => {
    writeLines(registryFile(root, 'outcomes.jsonl'), [clearance(CASE.prod), { ...clearance(CASE.script), apiVersion: 'v0' }, 'not json'])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(rowOf(out, CASE.prod).facts.clearance).toMatchObject({ attribution: 'test-changed-only', observedAt: '2026-11-22T05:00:00Z', specChanged: ['tests/wdio/specs/a.spec.js'] })
    expect(rowOf(out, CASE.script).facts.clearance).toBeNull()
    expect(out.quarantine).toEqual([
      { ref: 'output/automation-review/registry/outcomes.jsonl#L2', reason: 'INVALID_OUTCOME', detail: expect.stringContaining('apiVersion'), kind: 'outcome' },
      { ref: 'output/automation-review/registry/outcomes.jsonl#L3', reason: 'NOT_JSON', detail: null, kind: 'outcome' },
    ])
    expect(out.receipts.find((r) => r.sourceId === 'areview-outcomes')).toMatchObject({ status: 'partial', itemsRead: 3 })
  })

  it('each clearance also becomes a clearance lane row keyed by the call row id (T20), valid for the ledger', () => {
    writeLines(registryFile(root, 'outcomes.jsonl'), [clearance(CASE.prod)])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    const rows = out.rows.filter((r) => r.lane === 'clearance')
    expect(rows.map((r) => [r.facts.callRowId, r.source.ref])).toEqual([[rowOf(out, CASE.prod).id, 'output/automation-review/registry/outcomes.jsonl#L1']])
    rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(out.rows.filter((r) => r.lane === 'pipeline-tc')).toHaveLength(4)
  })

  it('a clearance naming no row is a warning of the areview-outcomes receipt', () => {
    writeLines(registryFile(root, 'outcomes.jsonl'), [{ ...clearance(CASE.prod), settles: null, value: { ...clearance(CASE.prod).value, call: 'nowhere' } }])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.rows.filter((r) => r.lane === 'clearance')).toEqual([])
    expect(out.receipts.find((r) => r.sourceId === 'areview-outcomes').warnings).toEqual([{ ref: 'output/automation-review/registry/outcomes.jsonl#L1', reason: 'CLEARANCE_WITHOUT_CALL', detail: 'nowhere' }])
    expect(out.receipts.find((r) => r.sourceId === 'areview-summary').warnings).toEqual([])
  })

  it('approvals.jsonl and schedule-log.jsonl are read only when present and only counted', () => {
    writeLines(registryFile(root, 'approvals.jsonl'), [{ apiVersion: 'qa-review/v1', kind: 'Approval', caseId: CASE.prod, for: 'diagnose', note: 'yes', approvedAt: '2026-11-21T06:00:00Z', by: 'owner' }])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.notes.registry).toEqual({ outcomes: null, approvals: 1, scheduleLog: null, scheduleSettings: null })
  })

  it('schedule-log.jsonl lines become areview-schedule rows (SPEC-scheduler, clarified in T21); an invalid line is quarantined', () => {
    const line = { slot: '2026-11-20T05:30:00Z', profile: 'afternoon', runId: RUN, session: 'A', startedAt: '2026-11-20T05:30:04Z', endedAt: '2026-11-20T06:10:00Z', state: 'handed-off', exitCode: 0 }
    writeLines(registryFile(root, 'schedule-log.jsonl'), [line, { ...line, session: 'B', state: 're-rendered', startedAt: '2026-11-20T06:10:05Z', endedAt: '2026-11-20T07:00:00Z' }, { ...line, state: 'rendering' }])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    const rows = out.rows.filter((r) => r.lane === 'areview-schedule')
    expect(rows).toHaveLength(2)
    rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(rows[0]).toMatchObject({
      id: 'areview-schedule:afternoon:2026-11-20T05%3A30%3A00Z:A:2026-11-20T05%3A30%3A04Z', date: '2026-11-20', project: null, job: null,
      facts: { profile: 'afternoon', slot: '2026-11-20T05:30:00Z', session: 'A', runId: RUN, state: 'handed-off', startedAt: '2026-11-20T05:30:04Z', endedAt: '2026-11-20T06:10:00Z', exitCode: 0, reason: null },
      source: { kind: 'areview-schedule', ref: 'output/automation-review/registry/schedule-log.jsonl#L1', hash: null, readAt: READ_AT },
    })
    expect(out.quarantine).toEqual([{ ref: 'output/automation-review/registry/schedule-log.jsonl#L3', reason: 'INVALID_SCHEDULE_LINE', detail: expect.stringMatching(/^state:/), kind: 'schedule' }])
    expect(out.notes.registry.scheduleLog).toBe(2)
  })

  it('schedule-settings.jsonl lines become areview-schedule-settings rows (T23, SPEC-scheduler "Owner change"); an invalid line is quarantined', () => {
    const line = { profile: 'afternoon', enabled: true, days: ['tue', 'thu'], at: '10:00', changedAt: '2026-11-19T08:00:00Z', by: 'cli' }
    writeLines(registryFile(root, 'schedule-settings.jsonl'), [line, { ...line, enabled: false, days: [], by: 'scorecard' }, { ...line, days: ['mon', 'mon'] }])
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    const rows = out.rows.filter((r) => r.lane === 'areview-schedule-settings')
    expect(rows).toHaveLength(2)
    rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(rows[0]).toMatchObject({
      id: 'areview-schedule-settings:afternoon:2026-11-19T08%3A00%3A00Z:1', date: '2026-11-19', project: null, view: null, job: null, model: null,
      facts: { profile: 'afternoon', enabled: true, days: ['tue', 'thu'], at: '10:00', changedAt: '2026-11-19T08:00:00Z', by: 'cli', line: 1 },
      source: { kind: 'areview-schedule-settings', ref: 'output/automation-review/registry/schedule-settings.jsonl#L1', hash: null, readAt: READ_AT },
    })
    expect(rows[1].facts).toMatchObject({ enabled: false, days: [], by: 'scorecard', line: 2 })
    expect(out.quarantine).toEqual([{ ref: 'output/automation-review/registry/schedule-settings.jsonl#L3', reason: 'INVALID_SCHEDULE_SETTINGS_LINE', detail: expect.stringMatching(/^days:/), kind: 'settings' }])
    expect(out.notes.registry.scheduleSettings).toBe(2)
    expect(out.receipts.find((r) => r.sourceId === 'areview-outcomes')).toMatchObject({ status: 'partial', itemsRead: 3 })
  })

  it('each run.json becomes an areview-run row with its state, wall-clock bounds and phases (T21)', () => {
    writeJson(join(runDir(root), 'run.json'), {
      apiVersion: 'automation-review/v1', runId: RUN, state: 're-rendered',
      history: [{ state: 'created', at: '2026-11-20T01:00:00Z' }, { state: 'rendered', at: '2026-11-20T01:20:00Z' }, { state: 're-rendered', at: '2026-11-20T03:00:00Z' }],
      phases: [{ name: 'gather', startedAt: '2026-11-20T01:00:00Z', endedAt: '2026-11-20T01:05:00Z' }, { name: 'render', startedAt: '2026-11-20T01:19:00Z', endedAt: '2026-11-20T01:20:00Z' }, { name: 'Bad Name', startedAt: 'x', endedAt: null }],
      errors: ['free text that never reaches the ledger'],
    })
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    const rows = out.rows.filter((r) => r.lane === 'areview-run')
    expect(rows).toEqual([{
      id: 'areview-run:afternoon:2026-11-20', lane: 'areview-run', date: '2026-11-20', project: null, view: null, job: null, model: null,
      facts: {
        runId: RUN, profile: 'afternoon', state: 're-rendered', complete: true, startedAt: '2026-11-20T01:00:00Z', endedAt: '2026-11-20T03:00:00Z',
        phases: [{ name: 'gather', startedAt: '2026-11-20T01:00:00Z', endedAt: '2026-11-20T01:05:00Z' }, { name: 'render', startedAt: '2026-11-20T01:19:00Z', endedAt: '2026-11-20T01:20:00Z' }],
      },
      source: { kind: 'areview-run', ref: 'output/automation-review/afternoon/2026-11-20/run.json', hash: expect.stringMatching(/^sha256:/), readAt: READ_AT },
    }])
    rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(JSON.stringify(out)).not.toContain('free text that never reaches the ledger')
  })

  it('a run that is not complete has no end; a run.json without a created instant has no row (nothing to time, no guess)', () => {
    const out = readAreview({ dataRoot: root, readAt: READ_AT }) // the fixture run.json: state only
    expect(out.rows.filter((r) => r.lane === 'areview-run')).toEqual([])
    writeJson(join(runDir(root), 'run.json'), { runId: RUN, state: 'handed-off', history: [{ state: 'created', at: '2026-11-20T01:00:00Z' }, { state: 'handed-off', at: '2026-11-20T02:00:00Z' }] })
    expect(readAreview({ dataRoot: root, readAt: READ_AT }).rows.find((r) => r.lane === 'areview-run').facts).toMatchObject({ complete: false, startedAt: '2026-11-20T01:00:00Z', endedAt: null })
  })

  it('session stamps under receipts/ are listed per run; an invalid stamp is quarantined', () => {
    writeJson(join(runDir(root), 'receipts', 'session-claude-a.json'), stamp('automation-review', 'a'))
    writeJson(join(runDir(root), 'receipts', 'session-claude-b.json'), stamp('automation-review-hand', 'b'))
    writeJson(join(runDir(root), 'receipts', 'session-claude-c.json'), stamp('qa-test-run', 'c'))
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.notes.runs).toEqual([{ runId: RUN, state: 're-rendered', rows: 4, sessions: [
      { skill: 'automation-review', runtime: 'claude', sessionId: 'a', startedAt: '2026-11-20T01:00:00.000Z', endedAt: '2026-11-20T01:20:00.000Z' },
      { skill: 'automation-review-hand', runtime: 'claude', sessionId: 'b', startedAt: '2026-11-20T01:00:00.000Z', endedAt: '2026-11-20T01:20:00.000Z' },
    ] }])
    expect(out.quarantine).toEqual([expect.objectContaining({ reason: 'STAMP_INVALID', detail: 'SKILL', kind: 'stamp' })])
  })

  it('three receipts, ok when nothing was quarantined', () => {
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.receipts.map((r) => [r.sourceId, r.status, r.itemsRead])).toEqual([['areview-summary', 'ok', 1], ['areview-hand', 'ok', 0], ['areview-outcomes', 'ok', 0]])
  })
})

describe('readAreview: data root edge cases', () => {
  let root

  beforeEach(() => { root = makeRoot() })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('no automation-review output: no rows, unavailable receipts (ROOT_MISSING), like the skill readers', () => {
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.receipts.map((r) => [r.sourceId, r.status, r.warnings])).toEqual([
      ['areview-summary', 'unavailable', [{ reason: 'ROOT_MISSING' }]],
      ['areview-hand', 'unavailable', [{ reason: 'ROOT_MISSING' }]],
      ['areview-outcomes', 'unavailable', [{ reason: 'ROOT_MISSING' }]],
    ])
    expect(out.notes.rootMissing).toBe(true)
  })

  it('the registry folder and folders that are not run ids are not runs', () => {
    withExampleRun(root)
    mkdirSync(join(runDir(root, 'afternoon', 'scratch')), { recursive: true })
    writeFileSync(join(root, 'output', 'automation-review', 'afternoon', 'notes.txt'), 'x')
    mkdirSync(join(root, 'output', 'automation-review', 'registry'), { recursive: true })
    expect(readAreview({ dataRoot: root, readAt: READ_AT }).rows).toHaveLength(4)
  })

  it('two runs on one review date: the earlier run is the call; a differing later call is a warning', () => {
    withExampleRun(root)
    const later = runDir(root, 'afternoon', '2026-11-20-2')
    mkdirSync(later, { recursive: true })
    const summary = JSON.parse(readFileSync(join(runDir(root), 'review-summary.json'), 'utf8'))
    const rerun = JSON.parse(JSON.stringify(summary).replaceAll('afternoon:2026-11-20:', 'afternoon:2026-11-20-2:').replace('"afternoon:2026-11-20"', '"afternoon:2026-11-20-2"'))
    writeJson(join(later, 'review-summary.json'), { ...rerun, cases: rerun.cases.map((c) => (c.tcId === 'BCIN-152_01' ? { ...c, class: 'ENV', handTo: null, decidedBy: 'rule:R-ENV-TRIGGER' } : c)) })
    const out = readAreview({ dataRoot: root, readAt: READ_AT })
    expect(out.rows).toHaveLength(4)
    expect(rowOf(out, CASE.script).facts.triage).toBe('script')
    expect(out.warnings).toEqual([expect.objectContaining({ reason: 'DUPLICATE_TC_CONFLICT', expected: 'script', actual: 'env' })])
  })
})
