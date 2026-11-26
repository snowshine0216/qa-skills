// `schedule due --profile <p> [--force]` (T24): the gate scheduled.sh asks before a scheduled session,
// over a temp data root (QA_SKILLS_MAIN_ROOT) with planted run.json files and a fixed clock. Read-only.
// 2026-11-16 is a Monday; 13:30 Asia/Shanghai = 05:30Z.
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scheduleSettingsPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { scheduleCommand } from '../../lib/cli/schedule.mjs'
import { main } from '../../run.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { plantFailProduct, profilesWithJira } from '../file/readyFixture.mjs'
import { plantFixable } from '../fix/readyFixture.mjs'
import { recentIndicatedRuns } from '../../lib/actions/recentRunsIo.mjs'

let root, now
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-due-')))
  now = '2026-11-16T06:00:00.000Z' // Mon 14:00 local, 30 min after the slot
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

// Every gate test reads a fake finished round: schedule due never reaches Jenkins in a test (readRound injected).
const READY = { roundId: 'customapp@1.0', platformVersion: '1.0', parents: [{ project: 'P', build: 1 }], jobs: [{ job: 'A', state: 'failed' }], pending: [], alreadyReviewed: [], isPending: false }
const deps = () => ({ env: { QA_SKILLS_MAIN_ROOT: root }, now: () => new Date(now), readRound: async () => READY })
const due = (...extra) => scheduleCommand(['due', '--profile', 'customapp', ...extra], deps())
const runDir = (folder) => join(root, 'output', 'automation-review', 'customapp', folder)
const plantRun = (folder, states) => {
  mkdirSync(runDir(folder), { recursive: true })
  const history = states.map(([state, at]) => ({ state, at }))
  writeFileSync(join(runDir(folder), 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: `customapp:${folder}`, state: history.at(-1).state, history }))
}
const writeSettings = (line) => {
  mkdirSync(dirname(scheduleSettingsPath(root)), { recursive: true })
  writeFileSync(scheduleSettingsPath(root), `${JSON.stringify(line)}\n`)
}

describe('schedule due', () => {
  it('no runs yet, inside the slot window: due, nothing to resume', async () => {
    expect(await due()).toEqual({
      exitCode: 0, command: 'schedule due', profile: 'customapp', timeZone: 'Asia/Shanghai',
      settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' },
      due: true, reason: 'due', slot: '2026-11-16T05:30:00Z', logSlot: '2026-11-16T05:30:00Z',
      lastRendered: null, open: null, latest: null, fileReady: [], fileHeld: [], fixReady: [],
      round: { proceed: true, reason: 'round-ready', roundId: 'customapp@1.0', platformVersion: '1.0', pending: 0, jobs: 1, alreadyReviewed: 0 },
    })
  })

  it('an unfinished run of this slot: due, and it is the run to resume', async () => {
    plantRun('2026-11-13', [['created', '2026-11-13T05:31:00Z'], ['rendered', '2026-11-13T06:00:00Z'], ['re-rendered', '2026-11-13T08:00:00Z']])
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['gathered', '2026-11-16T05:35:00Z'], ['awaiting-judgment', '2026-11-16T05:50:00Z']])
    const out = await due()
    expect(out).toMatchObject({ due: true, reason: 'due', lastRendered: '2026-11-13T06:00:00Z' })
    expect(out.open).toEqual({ runId: 'customapp:2026-11-16', runDir: runDir('2026-11-16'), state: 'awaiting-judgment', createdAt: '2026-11-16T05:31:00Z', renderedAt: null, phase: 'review' })
    expect(out.latest).toEqual({ ...out.open, phase: undefined })
  })

  it('re-rendered after the slot: not due', async () => {
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T05:55:00Z'], ['re-rendered', '2026-11-16T06:30:00Z']])
    expect(await due()).toMatchObject({ due: false, reason: 'not-due', lastRendered: '2026-11-16T05:55:00Z', open: null, latest: { runId: 'customapp:2026-11-16', state: 're-rendered' } })
  })

  // Pilot 2026-11-19: a run left at handed-off (session B failed) is finished by the next trigger: only its hand check.
  it('a run of this slot waiting for its hand check: due (hand-pending), resumed in the hand phase', async () => {
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T05:55:00Z'], ['handed-off', '2026-11-16T05:56:00Z']])
    expect(await due()).toMatchObject({ due: true, reason: 'hand-pending', open: { runId: 'customapp:2026-11-16', state: 'handed-off', phase: 'hand' } })
    expect(await due('--force')).toMatchObject({ due: true, reason: 'forced', open: { runId: 'customapp:2026-11-16', phase: 'hand' } })
  })

  it('hand-pending only while enabled and inside the 24 h window of the slot', async () => {
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T05:55:00Z'], ['handed-off', '2026-11-16T05:56:00Z']])
    now = '2026-11-17T06:00:00.000Z' // Tue, 24 h 30 min after the Monday slot
    expect(await due()).toMatchObject({ due: false, reason: 'not-due', open: null })
    now = '2026-11-16T06:00:00.000Z'
    writeSettings({ profile: 'customapp', enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-15T00:00:00Z', by: 'cli' })
    expect(await due()).toMatchObject({ due: false, reason: 'disabled', open: null })
  })

  it('--force overrides not-due; a rendered run is not resumed', async () => {
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T05:55:00Z']])
    expect(await due('--force')).toMatchObject({ due: true, reason: 'forced', open: null })
  })

  it('disabled: not due, the log slot still named; --force overrides it', async () => {
    writeSettings({ profile: 'customapp', enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-15T00:00:00Z', by: 'cli' })
    expect(await due()).toMatchObject({ due: false, reason: 'disabled', slot: null, logSlot: '2026-11-16T05:30:00Z' })
    expect(await due('--force')).toMatchObject({ due: true, reason: 'forced', slot: null, logSlot: '2026-11-16T05:30:00Z' })
  })

  it('forced while disabled resumes an unfinished run of the log slot', async () => {
    writeSettings({ profile: 'customapp', enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-15T00:00:00Z', by: 'cli' })
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['gathered', '2026-11-16T05:35:00Z']])
    expect((await due('--force')).open).toMatchObject({ runId: 'customapp:2026-11-16', state: 'gathered' })
  })

  it('a folder without a readable run.json is ignored; nothing is written', async () => {
    mkdirSync(runDir('2026-11-16'), { recursive: true })
    writeFileSync(join(runDir('2026-11-16'), 'run.json'), '{not json')
    expect(await due()).toMatchObject({ due: true, latest: null })
    expect(readdirSync(join(root, 'output', 'automation-review'))).toEqual(['customapp'])
  })

  it('an unknown profile exits 1', async () => {
    expect(await scheduleCommand(['due', '--profile', 'nope'], deps())).toMatchObject({ exitCode: 1, error: 'UNKNOWN_PROFILE' })
  })

  it('run.mjs prints it as one JSON line', async () => {
    const written = []
    expect(await main(['schedule', 'due', '--profile', 'customapp'], deps(), (s) => written.push(s))).toBe(0)
    expect(JSON.parse(written.join(''))).toMatchObject({ apiVersion: 'automation-review/v1', command: 'schedule due', due: true })
  })
})

// SPEC-actions F4: session C's work list rides on the gate, on any fire (due or not).
describe('schedule due fileReady', () => {
  const dueWith = (profilesDir) => scheduleCommand(['due', '--profile', 'customapp'], { ...deps(), profilesDir })

  it('lists the approved tickets of the last 30 days when handoff.jira is configured, also on a not-due fire', async () => {
    const caseId = plantFailProduct(root, { date: '2026-11-13' })
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T05:55:00Z'], ['re-rendered', '2026-11-16T06:30:00Z']])
    const out = await dueWith(profilesWithJira(root, PROFILES_DIR, 'customapp', { project: 'BCIN', issueType: 'Bug' }))
    expect(out).toMatchObject({ due: false, reason: 'not-due' })
    expect(out.fileReady).toEqual([{ runId: 'customapp:2026-11-13', runDir: runDir('2026-11-13'), caseId, tcId: 'TC85654', evidence: expect.any(String) }])
  })

  it('an approval on an earlier run that the newest run reclassifies is listed under fileHeld, not dropped (O1)', async () => {
    const caseId = plantFailProduct(root, { date: '2026-11-13' })
    const later = plantFailProduct(root, { date: '2026-11-15', approved: false })
    const path = join(runDir('2026-11-15'), 'cases', `${readdirSync(join(runDir('2026-11-15'), 'cases'))[0]}`)
    writeFileSync(path, JSON.stringify({ caseId: later, caseKey: 'wdio-jenkins:Menubar:TC85654', tcId: 'TC85654', job: 'Menubar', decision: { class: 'SCRIPT' } }))
    const out = await dueWith(profilesWithJira(root, PROFILES_DIR, 'customapp', { project: 'BCIN', issueType: 'Bug' }))
    expect(out.fileReady).toEqual([])
    expect(out.fileHeld).toEqual([{ caseId, tcId: 'TC85654', runId: 'customapp:2026-11-13', newestRunId: 'customapp:2026-11-15', newestState: 'not-needed' }])
  })

  it('is empty while handoff.jira is not configured', async () => {
    plantFailProduct(root, { date: '2026-11-13' })
    expect((await dueWith(profilesWithJira(root, PROFILES_DIR, 'customapp', null))).fileReady).toEqual([])
  })
})

// Checkpoint F O3: fileReady, fileHeld and fixReady come from one read of the recent runs.
describe('schedule due reads the recent runs once', () => {
  it('one recentIndicatedRuns call per schedule due, shared by fileReady and fixReady', async () => {
    plantFailProduct(root, { date: '2026-11-13' })
    plantFixable(root, { date: '2026-11-13', approvedAt: '2026-11-13T09:00:00Z' })
    const calls = []
    const readRecent = async (args) => { calls.push(args.profile.id); return recentIndicatedRuns(args) }
    const profilesDir = profilesWithJira(root, PROFILES_DIR, 'customapp', { project: 'BCIN', issueType: 'Bug' })
    const out = await scheduleCommand(['due', '--profile', 'customapp'], { ...deps(), profilesDir, readRecent })
    expect(out.fileReady).toHaveLength(1)
    expect(out.fixReady).toHaveLength(1)
    expect(calls).toEqual(['customapp'])
  })
})

// SPEC-actions F5: session D's work list rides on the gate too: approved fixes of an approved-draft profile.
describe('schedule due fixReady', () => {
  it('lists the approved fixes of the last 30 days, oldest approval first, also on a not-due fire', async () => {
    const late = plantFixable(root, { date: '2026-11-13', tc: 'TC2', approvedAt: '2026-11-14T09:00:00Z' })
    const early = plantFixable(root, { date: '2026-11-13', tc: 'TC1', approvedAt: '2026-11-13T09:00:00Z' })
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T05:55:00Z'], ['re-rendered', '2026-11-16T06:30:00Z']])
    const out = await due()
    expect(out).toMatchObject({ due: false, reason: 'not-due' })
    expect(out.fixReady.map((e) => [e.caseId, e.approvedAt])).toEqual([[early, '2026-11-13T09:00:00Z'], [late, '2026-11-14T09:00:00Z']])
  })

  it('is empty when nothing is approved', async () => {
    plantFixable(root, { date: '2026-11-13' })
    expect((await due()).fixReady).toEqual([])
  })
})

// SPEC D2 / T6: the round gate rides on schedule due. The round comes from the same Jenkins IO as `run` (profile proxy);
// tests inject it (d.readRound) so Jenkins is never contacted.
describe('schedule due: the round gate', () => {
  const job = (state, n = 5) => ({ job: 'A', source: 'CustomAppWebTest', parent: 'P#1', build: n, state })
  const roundOf = (over = {}) => ({ roundId: 'customapp@1.0', platformVersion: '1.0', parents: [{ project: 'P', build: 1 }], jobs: [job('failed')], pending: [], stragglers: [], excluded: [], alreadyReviewed: [], isPending: false, warnings: [], ...over })
  const pendingRound = roundOf({ pending: [{ job: 'C', build: 3, reason: 'building', startedAt: 1 }], isPending: true })
  const dueWithRound = (round, extra = {}) => scheduleCommand(['due', '--profile', 'customapp'], { ...deps(), readRound: async () => round, ...extra })
  // customapp: at 13:30 Asia/Shanghai; roundDeadline in the committed profile
  it('a pending round before the deadline: not due, reason round-pending, the gate reported', async () => {
    now = '2026-11-16T06:00:00.000Z' // Mon 14:00 local, before the 16:00 deadline
    const out = await dueWithRound(pendingRound)
    expect(out).toMatchObject({ due: false, reason: 'round-pending', round: { proceed: false, reason: 'round-pending', roundId: 'customapp@1.0', platformVersion: '1.0', pending: 1, jobs: 1 } })
  })

  it('the same round after the deadline: due, round-deadline-passed', async () => {
    now = '2026-11-16T08:30:00.000Z' // 16:30 local
    expect(await dueWithRound(pendingRound)).toMatchObject({ due: true, reason: 'due', round: { proceed: true, reason: 'round-deadline-passed' } })
  })

  it('a finished round: due, round-ready', async () => {
    expect(await dueWithRound(roundOf())).toMatchObject({ due: true, reason: 'due', round: { proceed: true, reason: 'round-ready' } })
  })

  it('nothing new in the round: not due, round-already-reviewed', async () => {
    expect(await dueWithRound(roundOf({ jobs: [], alreadyReviewed: [{ job: 'A', build: 5 }] }))).toMatchObject({ due: false, reason: 'round-already-reviewed', round: { proceed: false } })
  })

  it('--force skips the round gate (and never reads Jenkins)', async () => {
    let read = 0
    const out = await scheduleCommand(['due', '--profile', 'customapp', '--force'], { ...deps(), readRound: async () => { read += 1; return pendingRound } })
    expect(out).toMatchObject({ due: true, reason: 'forced' })
    expect(read).toBe(0)
  })

  it('a gate that is not due anyway does not read Jenkins', async () => {
    let read = 0
    now = '2026-11-16T03:00:00.000Z' // 11:00 local: before the 13:30 slot
    const out = await scheduleCommand(['due', '--profile', 'customapp'], { ...deps(), readRound: async () => { read += 1; return roundOf() } })
    expect(out).toMatchObject({ due: false, reason: 'not-due' })
    expect(read).toBe(0)
  })

  it('an open run to resume or a pending hand check is not held back by the round', async () => {
    plantRun('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['gathered', '2026-11-16T05:35:00Z']])
    expect(await dueWithRound(pendingRound)).toMatchObject({ due: true, open: { runId: 'customapp:2026-11-16', state: 'gathered' } })
  })

  it('Jenkins unreachable: the gate does not block (the run itself reports it); the error is named', async () => {
    const out = await dueWithRound(null, { readRound: async () => { throw new Error('view-snapshot failed') } })
    expect(out).toMatchObject({ due: true, reason: 'due', round: { proceed: true, reason: 'round-unread', error: 'view-snapshot failed' } })
  })
})
