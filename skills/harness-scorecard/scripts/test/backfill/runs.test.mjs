import { describe, expect, it } from 'vitest'
import { groupRuns } from '../../lib/backfill/runs.mjs'

const stamp = (skill, runDir, sessionId, startedAt, runtime = 'claude') =>
  ({ skill, runtime, sessionId, startedAt, endedAt: startedAt.replace('T0', 'T1'), runDir })

describe('groupRuns', () => {
  it('groups stamps into runs of the five skills, ordered by skill then runDir, sessions in start order', () => {
    const runs = groupRuns([
      stamp('qa-test-run', 'qa-test-run/K/runs/b', 's2', '2026-11-18T02:00:00.000Z'),
      stamp('qa-test-run', 'qa-test-run/K/runs/b', 's1', '2026-11-18T01:00:00.000Z', 'codex'),
      stamp('defect-verify', 'defect-verify/K/r1', 's3', '2026-11-18T03:00:00.000Z'),
      stamp('qa-test-run', 'qa-test-run/K/runs/a', 's4', '2026-11-18T04:00:00.000Z'),
    ])
    expect(runs.map((r) => [r.skill, r.runDir])).toEqual([
      ['defect-verify', 'defect-verify/K/r1'], ['qa-test-run', 'qa-test-run/K/runs/a'], ['qa-test-run', 'qa-test-run/K/runs/b'],
    ])
    expect(runs[2].sessions).toEqual([
      { runtime: 'codex', sessionId: 's1', startedAt: '2026-11-18T01:00:00.000Z', endedAt: '2026-11-18T11:00:00.000Z' },
      { runtime: 'claude', sessionId: 's2', startedAt: '2026-11-18T02:00:00.000Z', endedAt: '2026-11-18T12:00:00.000Z' },
    ])
  })

  it('skips --case folders, other skills and old-name duplicates of one session', () => {
    const runs = groupRuns([
      stamp('qa-wdio-fix-jobs', 'automation-review/p/r/handoff/fix/case-1', 's1', '2026-11-18T01:00:00.000Z'),
      stamp('automation-review', 'automation-review/p/r', 's2', '2026-11-18T01:00:00.000Z'),
      stamp('rtt-verify', 'defect-verify/K/r1', 's3', '2026-11-18T01:00:00.000Z'),
      stamp('defect-verify', 'defect-verify/K/r1', 's3', '2026-11-18T01:00:00.000Z'),
    ])
    expect(runs).toEqual([{ skill: 'defect-verify', runDir: 'defect-verify/K/r1', sessions: [
      { runtime: 'claude', sessionId: 's3', startedAt: '2026-11-18T01:00:00.000Z', endedAt: '2026-11-18T11:00:00.000Z' },
    ] }])
  })

  it('takes an injected --case predicate (an approved-draft plan read at the I/O edge)', () => {
    const runs = groupRuns([stamp('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/f1', 's1', '2026-11-18T01:00:00.000Z')], { isCase: () => true })
    expect(runs).toEqual([])
  })
})
