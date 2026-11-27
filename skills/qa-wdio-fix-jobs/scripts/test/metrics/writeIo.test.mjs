// `run.sh metrics --run-dir <dir> [--dry-run]` (metricsCommand.mjs + writeIo.mjs): the I/O edge that writes a direct
// run's wdio_fix_run records, one per round (SPEC-fixjobs-metrics). Subprocess tests on real temp folders under
// a temp primary checkout, with a real fixture transcript in a temp projects dir; never output/.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readTaskMetrics, validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { gatherWdioFix } from '../../lib/metrics/writeIo.mjs'
import { prLinkFileName, parsePrUrl } from '../../lib/pr/prLinkEvent.mjs'
import { DIGEST_1, DIGEST_2, FOLDER, T, planWith, prEvent, short, verb } from './fixtures.mjs'
import {
  S1, S2, cleanup, envOf, lines, metricsFiles, newRoot, runFolder, runSh, writeJson, writeStamp, writeTrace, writeTranscript,
} from './ioFixtures.mjs'

const roots = []
afterEach(() => cleanup(roots))
const SLOW = 3 * BASH_TIMEOUT_MS + 5000

const effortLine = (at, activity, minutes, round) => JSON.stringify({ schema: 'qa-human-effort/v1', at, skill: 'qa-wdio-fix-jobs', activity, minutes, round, note: null })

// One approved round with a PR: diagnosis and the plan halt before 10:00, the approved work after it.
const approvedFolder = () => {
  const folder = runFolder(newRoot(roots))
  writeJson(folder.dir, 'work/fix_plan.json', planWith(DIGEST_1, T('10:00:00')))
  writeTrace(folder.dir, [...verb('09:50:00', '10:00:00', 'plan-review'), ...verb('10:10:00', '10:15:00', 'validate'), ...verb('10:35:00', '10:36:00', 'record-pr')])
  writeJson(folder.dir, `events/${prLinkFileName(parsePrUrl('https://github.com/mstr-kiai/web-dossier/pull/25302'))}`, prEvent('10:35:30'))
  writeStamp(folder.dir, { sessionId: S1, startedAt: T('09:30:00'), endedAt: T('10:40:00') })
  writeTranscript(folder.projects, S1, [['09:40:00', 4000], ['10:05:00', 3000], ['10:12:00', 2000]])
  return folder
}

// Records in round order: draft first, then by approval time.
const byRound = (records) => [...records].sort((a, b) => String(a.context.approved_at ?? '').localeCompare(String(b.context.approved_at ?? '')))

const recordsOf = (dir) => readTaskMetrics(dir).map((r) => {
  expect(r.errors).toEqual([])
  return r.record
})

const request = (hms, effort) => JSON.stringify({ type: 'api-request', timestamp: T(hms), params: { model: 'claude-opus-5-5', output_config: { effort } } })
const sessionAttempts = (folder) => gatherWdioFix({ runDir: folder.dir, now: new Date(T('11:00:00')), projectsDir: folder.projects, skillMdPath: '' })
  .records.flatMap((r) => r.attempts).filter((a) => a.kind === 'session')

describe('gatherWdioFix: thinking effort (SPEC-nft-tab-layout L5)', () => {
  it('sets thinking_effort on each session attempt when the transcript carries effort', () => {
    const folder = approvedFolder()
    appendFileSync(join(folder.projects, 'proj', `${S1}.jsonl`), lines([request('09:40:10', 'high'), request('10:05:10', 'high')]))
    const attempts = sessionAttempts(folder)
    expect(attempts.length).toBeGreaterThan(0)
    expect(attempts.map((a) => a.thinking_effort)).toEqual(attempts.map(() => 'high'))
  })

  it('leaves the key absent when the transcript carries none', () => {
    const attempts = sessionAttempts(approvedFolder())
    expect(attempts.length).toBeGreaterThan(0)
    expect(attempts.some((a) => 'thinking_effort' in a)).toBe(false)
  })
})

describe('run.sh metrics writes one valid wdio_fix_run record per round', () => {
  it('writes the draft and the approved round, with cost, gate clock, PR facts and owner minutes', { timeout: SLOW }, () => {
    const folder = approvedFolder()
    mkdirSync(join(folder.dir, 'metrics'))
    writeFileSync(join(folder.dir, 'metrics', 'human-effort.jsonl'), lines([effortLine(T('10:00:30'), 'plan-approval', 3, `${FOLDER}@draft`)]))
    const r = runSh(['metrics', '--run-dir', folder.dir], envOf(folder))
    expect(r.status, r.stderr).toBe(0)
    expect(r.stderr).toBe('')
    expect(JSON.parse(r.stdout).written).toHaveLength(2)
    const records = byRound(recordsOf(folder.dir))
    expect(records.map((x) => [x.round_id, x.agent_verdict, x.llm_cost_source, x.harness_version])).toEqual([
      [`${FOLDER}@draft`, 'proposal-only', 'transcript', '0.2.0'],
      [`${FOLDER}@${short(DIGEST_1)}`, 'pr-opened', 'transcript', '0.2.0'],
    ])
    const [draft, round] = records
    expect(draft.context).toMatchObject({ gate_wall_seconds: 600, human_minutes_plan_approval: 3 })
    expect(draft.human_intervention_minutes).toBe(3)
    expect(round.context).toMatchObject({ plan_digest: DIGEST_1, approved_at: T('10:00:00'), pr_count: 1, failed_tc_count: 2, build: '409', jobs: FOLDER })
    expect(round.evidence).toEqual(['work/fix_plan.json', 'trace.jsonl', 'events/', 'metrics/human-effort.jsonl', 'receipts/'])
    expect(draft.llm_cost_usd).toBeGreaterThan(0)
    expect(round.llm_cost_usd).toBeGreaterThan(0)
  })

  it('--dry-run prints the records and writes nothing, not even a stamp', { timeout: SLOW }, () => {
    const folder = approvedFolder()
    const stamp = join(folder.dir, 'receipts', `session-claude-${S1}.json`)
    const before = readFileSync(stamp, 'utf8')
    const r = runSh(['metrics', '--run-dir', folder.dir, '--dry-run'], envOf(folder))
    expect(r.status, r.stderr).toBe(0)
    const out = JSON.parse(r.stdout)
    expect(out.dryRun).toBe(true)
    expect(out.records.map((x) => x.task_id)).toEqual([`wdio_fix:${FOLDER}:draft`, `wdio_fix:${FOLDER}:${short(DIGEST_1)}`])
    out.records.forEach((x) => expect(validateTaskMetrics(x, { runDir: folder.dir })).toEqual([]))
    expect(metricsFiles(folder.dir)).toEqual([])
    expect(readFileSync(stamp, 'utf8')).toBe(before)
  })

  it('stamps the session end, so the agent work after the last verb counts', { timeout: SLOW }, () => {
    const folder = approvedFolder()
    expect(runSh(['metrics', '--run-dir', folder.dir], envOf(folder)).status).toBe(0)
    const stamp = JSON.parse(readFileSync(join(folder.dir, 'receipts', `session-claude-${S1}.json`), 'utf8'))
    expect(stamp.startedAt).toBe(T('09:30:00'))
    expect(Date.parse(stamp.endedAt)).toBeGreaterThan(Date.parse(T('10:40:00')))
  })

  it('a Codex session makes the cost unavailable: every attempt and step cost is null', { timeout: SLOW }, () => {
    const folder = runFolder(newRoot(roots))
    writeJson(folder.dir, 'work/fix_plan.json', planWith(DIGEST_1, T('10:00:00')))
    writeTrace(folder.dir, verb('10:10:00', '10:15:00', 'validate'))
    writeStamp(folder.dir, { sessionId: 'codex-thread-1', runtime: 'codex', startedAt: T('10:01:00'), endedAt: T('10:20:00') })
    const r = runSh(['metrics', '--run-dir', folder.dir], envOf(folder, S2))
    expect(r.status, r.stderr).toBe(0)
    const [record] = recordsOf(folder.dir)
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
    expect(record.attempts.every((a) => a.llm_cost_usd === null)).toBe(true)
    expect(record.steps.every((s) => s.llm_cost_usd === null)).toBe(true)
  })
})

describe('rounds by authorization digest survive a re-approval and re-runs', () => {
  it('a second digest adds a round; re-running neither duplicates nor loses the first round', { timeout: 3 * SLOW }, () => {
    const folder = approvedFolder()
    expect(runSh(['metrics', '--run-dir', folder.dir], envOf(folder)).status).toBe(0)
    expect(metricsFiles(folder.dir)).toHaveLength(2)

    // An assertion change re-approved the plan: fix_plan.json now holds only the second approval.
    writeJson(folder.dir, 'work/fix_plan.json', planWith(DIGEST_2, T('11:00:00')))
    writeStamp(folder.dir, { sessionId: S2, startedAt: T('10:50:00'), endedAt: T('11:30:00') })
    writeTranscript(folder.projects, S2, [['10:55:00', 1200], ['11:05:00', 2500]])
    const second = runSh(['metrics', '--run-dir', folder.dir], envOf(folder, S2))
    expect(second.status, second.stderr).toBe(0)
    const digestRounds = (dir) => byRound(recordsOf(dir)).filter((x) => x.context.plan_digest !== null)
    expect(digestRounds(folder.dir).map((x) => [x.round_id, x.context.plan_digest, x.context.approved_at])).toEqual([
      [`${FOLDER}@${short(DIGEST_1)}`, DIGEST_1, T('10:00:00')], [`${FOLDER}@${short(DIGEST_2)}`, DIGEST_2, T('11:00:00')],
    ])
    const files = metricsFiles(folder.dir)
    expect(files).toHaveLength(3)

    const third = runSh(['metrics', '--run-dir', folder.dir], envOf(folder, S2))
    expect(third.status, third.stderr).toBe(0)
    expect(metricsFiles(folder.dir)).toEqual(files)
    expect(digestRounds(folder.dir)).toHaveLength(2)
    const first = recordsOf(folder.dir).find((x) => x.context.plan_digest === DIGEST_1)
    expect(first.agent_verdict).toBe('pr-opened')
  })
})

describe('run.sh metrics leaves an approved-draft --case folder untouched', () => {
  it('writes no record and no stamp, and says so', { timeout: SLOW }, () => {
    const root = newRoot(roots)
    const folder = runFolder(root, ['output', 'automation-review', 'afternoon', '2026-11-26-1', 'handoff', 'fix', 'library-home-tc00001'])
    writeJson(folder.dir, 'work/fix_plan.json', planWith(DIGEST_1, T('10:00:00')))
    writeTrace(folder.dir, verb('10:10:00', '10:15:00', 'validate'))
    const r = runSh(['metrics', '--run-dir', folder.dir], envOf(folder))
    expect(r.status, r.stderr).toBe(0)
    expect(JSON.parse(r.stdout)).toEqual({ skipped: expect.stringMatching(/--case folder/) })
    expect(existsSync(join(folder.dir, 'metrics'))).toBe(false)
    expect(existsSync(join(folder.dir, 'receipts'))).toBe(false)
  })
})

describe('run.sh metrics refuses bad input with exit 2 and one error line', () => {
  it('a missing --run-dir, a missing folder, and a folder outside output/qa-wdio-fix-jobs/', { timeout: SLOW }, () => {
    const root = newRoot(roots)
    const env = envOf({ root, projects: join(root, 'projects') })
    const usage = runSh(['metrics'], env)
    expect(usage.status).toBe(2)
    expect(JSON.parse(usage.stderr.trim()).error).toMatch(/--run-dir/)
    const missing = runSh(['metrics', '--run-dir', join(root, 'output', 'qa-wdio-fix-jobs', 'nope')], env)
    expect(missing.status).toBe(2)
    const stray = runFolder(root, ['elsewhere', FOLDER])
    const outside = runSh(['metrics', '--run-dir', stray.dir], env)
    expect(outside.status).toBe(2)
    expect(JSON.parse(outside.stderr.trim()).error).toMatch(/output\/qa-wdio-fix-jobs/)
    expect(existsSync(join(stray.dir, 'metrics'))).toBe(false)
  })
})
