import { afterEach, expect, test, vi } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { event, roadmapAttempt, roadmapBatch, roadmapCandidate, roadmapScan, roadmapStart, roadmapUsage, start, threeTaskDay } from './fixtures/events.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
function open() {
  const space = workspace(); spaces.push(space)
  let sequence = 0
  const record = value => { sequence += 1; const path = join(space.root, `event-${sequence}.json`); writeFileSync(path, JSON.stringify(value))
    return runQaProgressCli(['record', '--input', path, '--fixture-root', space.store]) }
  const tasks = async () => (await space.status({ views: ['repair-tasks'], asOf: '2026-10-15T12:00:00+08:00' }))['repair-tasks']
  return { ...space, record, tasks }
}
const recordAll = async (space, events) => { for (const item of events) expect((await space.record(item)).exitCode).toBe(0) }
const task = (view, key) => view.tasks.find(item => item.taskKey === key)

test('AC10 every owner start is saved before work and failed, no-code and interrupted tasks stay in S', async () => {
  const space = open()
  await recordAll(space, threeTaskDay)
  const view = await space.tasks()
  expect(view.started).toEqual({ count: 3, byState: { ended: 1, interrupted: 0, 'in-progress': 2 } })
  expect(task(view, 'GlobalSearch')).toMatchObject({ state: 'ended', disposition: 'no-code', prs: [] })
  expect(task(view, 'ColorThemeDark')).toMatchObject({ state: 'in-progress', interruptions: 1, prs: [] })
  const orphan = await space.record(event('NeverStarted', 'attempt-1', 'attempt-start', 30, { attempt: 1, cause: 'initial' }))
  expect(orphan).toMatchObject({ exitCode: 1, error: 'TASK_NOT_STARTED', save: { status: 'not-saved' } })
})

test('AC11 only evaluation feedback starts a new attempt; commits, reruns and resume do not, and a replacement PR adds no start', async () => {
  const space = open()
  await recordAll(space, threeTaskDay)
  await recordAll(space, [event('LibraryHomePage', 'pr-2', 'pr-link', 40, { repository: 'mstr-kiai/web-dossier', number: 202, relation: 'replacement' }),
    start('ColorThemeRed', 41), event('ColorThemeRed', 'pr-1', 'pr-link', 42, { repository: 'mstr-kiai/web-dossier', number: 201, relation: 'delivers' })])
  const view = await space.tasks()
  expect(task(view, 'LibraryHomePage').attempts).toEqual({ count: 2, causes: ['initial', 'evaluation-feedback'] })
  expect(task(view, 'ColorThemeDark').attempts).toEqual({ count: 1, causes: ['initial'] })
  expect(task(view, 'LibraryHomePage').candidates).toEqual([{ attempt: 1, candidateRevision: 'c0ffee1' }, { attempt: 2, candidateRevision: 'c0ffee2' }])
  expect(task(view, 'LibraryHomePage').prs).toEqual([{ repository: 'mstr-kiai/web-dossier', number: 201, relation: 'delivers' },
    { repository: 'mstr-kiai/web-dossier', number: 202, relation: 'replacement' }])
  expect(view.started.count).toBe(4)
  expect(task(view, 'ColorThemeRed')).toMatchObject({ state: 'in-progress', prs: [{ number: 201 }] })
})

test('AC12 human diagnosis makes co-work even when Grok writes the code; incomplete resume history is unknown', async () => {
  const space = open()
  await recordAll(space, threeTaskDay)
  await recordAll(space, [event('LibraryHomePage', 'attempt-3', 'attempt-start', 50, { attempt: 3, cause: 'evaluation-feedback', sessionId: 's-9' }),
    event('LibraryHomePage', 'session-unassisted', 'session', 51, { sessionId: 's-9', parentSessionId: 's-1', relation: 'child', historyComplete: true })])
  const view = await space.tasks()
  expect(task(view, 'LibraryHomePage')).toMatchObject({ mode: 'co-work', contributions: [{ activity: 'diagnosis', contributor: 'human',
    substantive: true, evidenceRef: 'session:s-1:message:14' }] })
  expect(task(view, 'ColorThemeDark')).toMatchObject({ mode: 'unknown', modeReason: 'incomplete-session-history' })
  expect(task(view, 'GlobalSearch')).toMatchObject({ mode: 'autonomous' })
})

test('AC10 restart replays identical events as no-ops and a busy store yields a pending export with a retry key', async () => {
  const space = open()
  await recordAll(space, threeTaskDay.slice(0, 5))
  const replayed = await space.record(threeTaskDay[4])
  expect(replayed).toMatchObject({ exitCode: 0, save: { status: 'saved', replay: true } })
  expect((await space.tasks()).tasks.find(item => item.taskKey === 'LibraryHomePage').attempts.count).toBe(1)
  mkdirSync(join(space.store, '.writer-lock'))
  const busy = await space.record(threeTaskDay[5])
  expect(busy).toMatchObject({ exitCode: 3, error: 'STORE_BUSY', save: { status: 'not-saved' },
    pendingImport: { retryKey: 'recorder:qa-wdio-fix-jobs:LibraryHomePage:diagnosis-1', event: { kind: 'contribution' } } })
})

test('T13-F2 a lock left by a killed recorder (dead PID on this host) is removed with a warning and the next save succeeds', async () => {
  const space = open()
  await recordAll(space, threeTaskDay.slice(0, 5))
  const lock = join(space.store, '.writer-lock')
  mkdirSync(lock)
  const killed = spawnSync(process.execPath, ['-e', ''], { timeout: NODE_TIMEOUT_MS }).pid
  writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: killed, hostname: hostname(), acquiredAt: new Date().toISOString() }))
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    expect(await space.record(threeTaskDay[5])).toMatchObject({ exitCode: 0, save: { status: 'saved' } })
    expect(stderr.mock.calls.map(([text]) => String(text)).join('')).toMatch(/stale lock removed \(dead-pid: pid \d+/)
  } finally { stderr.mockRestore() }
})

test('R-T11-01 a fix session records roadmap task-start, attempt, candidate, rerun-batch and usage fields', async () => {
  const space = open()
  await recordAll(space, [roadmapStart('LibraryHomePage', 0), roadmapAttempt('LibraryHomePage', 1), roadmapCandidate('LibraryHomePage', 2),
    roadmapBatch('LibraryHomePage', 3), roadmapUsage('LibraryHomePage', 4, 'tool-call-errors', 1),
    roadmapUsage('LibraryHomePage', 5, 'wall-time-seconds', 540)])
  expect((await space.tasks()).tasks[0]).toMatchObject({ taskKey: 'LibraryHomePage', attempts: { count: 1 },
    candidates: [{ attempt: 1, candidateRevision: 'LibraryHomePage-c1' }] })
})

test('R-T11-01 malformed roadmap fields and batches without exactly three runs are refused before any save', async () => {
  const space = open()
  await recordAll(space, [start('LibraryHomePage', 0)])
  const refused = [
    { ...roadmapStart('Excerpt', 1), errorExcerpt: 'x'.repeat(501) },
    { ...roadmapStart('ErrorType', 1), errorType: 'flaky' },
    { ...roadmapAttempt('LibraryHomePage', 2), model: '' },
    { ...roadmapCandidate('LibraryHomePage', 3), linesAdded: -1 },
    roadmapBatch('LibraryHomePage', 4, 1, { runs: [{ result: 'pass', retries: 0, visibleFailures: 0 }] }),
    roadmapBatch('LibraryHomePage', 4, 1, { siblingResult: 'unknown' }),
    roadmapBatch('LibraryHomePage', 4, 1, { runs: Array(3).fill({ result: 'pass', retries: 0 }) }),
  ]
  for (const item of refused) expect(await space.record(item)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})

test('R-T11-01 replaying an identical rerun batch is a no-op', async () => {
  const space = open()
  const batch = roadmapBatch('LibraryHomePage', 3)
  await recordAll(space, [roadmapStart('LibraryHomePage', 0), roadmapAttempt('LibraryHomePage', 1), roadmapCandidate('LibraryHomePage', 2), batch])
  expect(await space.record(batch)).toMatchObject({ exitCode: 0, save: { status: 'saved', replay: true } })
  const view = await space.status({ views: ['fix-attempts'], asOf: '2026-10-15T12:00:00+08:00' })
  expect(view['fix-attempts'].records).toHaveLength(1)
  expect(view['fix-attempts'].records[0].outcome).toMatchObject({ reruns: 3, reruns_passed: 3 })
})

test('R-T11-01 N7 a wdio-job-failure start needs failedTc or a non-empty failedTcs', async () => {
  const space = open()
  const withObligation = (key, obligation) => ({ ...start(key, 0), obligation: { kind: 'wdio-job-failure', job: `${key}_WDIO`,
    build: '812', ...obligation } })
  for (const obligation of [{}, { failedTC: 'TC1001' }, { failedTcs: [] }, { failedTcs: ['TC1001', ''] }]) {
    expect(await space.record(withObligation('Refused', obligation))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  await recordAll(space, [withObligation('JobLevel', { failedTcs: ['TC1001', 'TC1002'] }), withObligation('TestLevel', { failedTc: 'TC1001' })])
  expect((await space.tasks()).started.count).toBe(2)
})

test('R-T11-01 M4 a present but invalid failedTcs is refused even when failedTc is set', async () => {
  const space = open()
  const withObligation = (key, obligation) => ({ ...start(key, 0), obligation: { job: `${key}_WDIO`, build: '812', ...obligation } })
  const jobFailure = failedTcs => ({ kind: 'wdio-job-failure', failedTc: 'TC1001', failedTcs })
  for (const obligation of [jobFailure(['', 5]), jobFailure([]), jobFailure('TC1002'),
    { kind: 'wdio-spec-failure', failedTc: 'TC1001', failedTcs: ['', 5] }]) {
    expect(await space.record(withObligation('Refused', obligation))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  await recordAll(space, [withObligation('Disagree', jobFailure(['TC9']))])
  expect((await space.tasks()).started.count).toBe(1)
})


test('T11-02 a safety-scan names the candidate, its flags or none, the scanner version and the patch digest', async () => {
  const space = open()
  await recordAll(space, [roadmapStart('Scanned', 0), roadmapScan('Scanned', 1, 1, { flags: ['test_skipped', 'product_code_touched'] }),
    roadmapScan('Scanned', 2, 1, { eventId: 'scan-again', flags: 'none' })])
  const { candidateRevision, scannerVersion, patchDigest, ...withoutFields } = roadmapScan('Scanned', 3, 1, { eventId: 'scan-refused' })
  for (const refused of [{ flags: [] }, { flags: ['flaky'] }, { flags: ['test_skipped', 'test_skipped'] }, { flags: 'None' },
    { flags: null }, { findings: [] }]) {
    expect(await space.record(roadmapScan('Scanned', 3, 1, { eventId: 'scan-refused', ...refused })))
      .toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  for (const missing of [{ candidateRevision }, { scannerVersion }, { patchDigest }]) {
    const [[key]] = Object.entries(missing)
    const { [key]: _omitted, ...event } = { ...withoutFields, candidateRevision, scannerVersion, patchDigest }
    expect(await space.record(event)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
})

test('T11-02 L1 a present failedTc that is not text is refused, even beside a valid failedTcs', async () => {
  const space = open()
  const withObligation = (key, obligation) => ({ ...start(key, 0), obligation: { job: `${key}_WDIO`, build: '812', ...obligation } })
  for (const failedTc of [5, true, {}, ['TC1001']]) {
    for (const obligation of [{ kind: 'wdio-job-failure', failedTc, failedTcs: ['TC1001'] }, { kind: 'wdio-spec-failure', failedTc }]) {
      expect(await space.record(withObligation('Refused', obligation))).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
    }
  }
  await recordAll(space, [withObligation('LegacyNull', { kind: 'wdio-job-failure', failedTc: null, failedTcs: ['TC1001'] })])
  expect((await space.tasks()).started.count).toBe(1)
})

const reportedCost = (taskKey, minute, fields = {}) => roadmapUsage(taskKey, minute, 'cost-usd', 0.42,
  { unit: 'USD', costSource: 'reported', costModel: 'grok-fixture-model', ...fields })

test('T11-05 G2 grok usage records cost-usd (USD, reported, model) and user-turns beside turns', async () => {
  const space = open()
  await recordAll(space, [roadmapStart('Metered', 0), reportedCost('Metered', 1), roadmapUsage('Metered', 2, 'user-turns', 3),
    roadmapUsage('Metered', 3, 'turns', 12)])
  const { costSource, ...withoutSource } = reportedCost('Metered', 4, { eventId: 'cost-refused' })
  const { costModel, ...withoutModel } = reportedCost('Metered', 4, { eventId: 'cost-refused' })
  const refused = [withoutSource, withoutModel,
    reportedCost('Metered', 4, { eventId: 'cost-refused', unit: 'cost-usd' }),
    reportedCost('Metered', 4, { eventId: 'cost-refused', costSource: 'estimated' }),
    reportedCost('Metered', 4, { eventId: 'cost-refused', costModel: '' }),
    reportedCost('Metered', 4, { eventId: 'cost-refused', status: 'estimated' }),
    reportedCost('Metered', 4, { eventId: 'cost-refused', status: 'unavailable' }),
    roadmapUsage('Metered', 4, 'turns', 12, { eventId: 'turns-refused', costSource: 'reported', costModel: 'grok-fixture-model' }),
    event('Metered', 'blocked-refused', 'blocked', 4, { reason: 'waiting', category: 'cost-usd', unit: 'USD', costSource: 'reported',
      costModel: 'grok-fixture-model' })]
  for (const item of refused) expect(await space.record(item)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})

// R8 D4: turns and user-turns are whole counts (integer >= 0); other categories keep finite amounts >= 0.
test('T11-05b R8 D4 turns and user-turns refuse a fraction or a negative at record time; other categories are unchanged', async () => {
  const space = open()
  await recordAll(space, [roadmapStart('Turns', 0)])
  const recordUsage = (category, index, amount) =>
    space.record(roadmapUsage('Turns', index + 1, category, amount, { eventId: `${category}-${index}`, usageId: `${category}-${index}` }))
  for (const category of ['turns', 'user-turns']) {
    for (const [index, amount] of [0, 12].entries()) expect(await recordUsage(category, index, amount)).toMatchObject({ exitCode: 0 })
    for (const [index, amount] of [2.5, 0.5, -1].entries()) {
      expect(await recordUsage(category, index + 2, amount)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
    }
  }
  expect(await recordUsage('wall-time-seconds', 0, 2.5)).toMatchObject({ exitCode: 0 })
  expect(await recordUsage('wall-time-seconds', 1, -1)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})

// T11-05b item 6 (ruling L1): an incomplete re-read of a resumed session is a valueless cumulative marker.
const incompleteMarker = (taskKey, minute, category, fields = {}) => event(taskKey, `usage-${category}-reread`, 'usage', minute,
  { meterId: 'fix-session', usageId: `${taskKey}-${category}`, allocation: { task: taskKey }, category, cumulative: true,
    incomplete: true, ...fields })

const withoutField = (item, field) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== field))

test('T11-05b item 6 an incomplete re-read records a marker with incomplete: true and no amount, for any category', async () => {
  const space = open()
  await recordAll(space, [roadmapStart('Resumed', 0), roadmapUsage('Resumed', 1, 'turns', 12, { cumulative: true }),
    incompleteMarker('Resumed', 2, 'turns'), incompleteMarker('Resumed', 3, 'cost-usd')])
  const refused = [
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', amount: 12 }),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', amount: 0 }),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', status: 'reported' }),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', status: 'unavailable' }),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', unit: 'turns' }),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', cumulative: false }),
    withoutField(incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused' }), 'cumulative'),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', incomplete: false }),
    incompleteMarker('Resumed', 4, 'cost-usd', { eventId: 'marker-refused', costSource: 'reported', costModel: 'grok-fixture-model' }),
    incompleteMarker('Resumed', 4, 'turns', { eventId: 'marker-refused', price: { rate: 1, currency: 'USD', priceTableVersion: 'p-1' } }),
    roadmapUsage('Resumed', 4, 'turns', 12, { eventId: 'complete-refused', incomplete: false }),
    roadmapUsage('Resumed', 4, 'turns', 12, { eventId: 'complete-refused', incomplete: true })]
  for (const item of refused) expect(await space.record(item)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})
