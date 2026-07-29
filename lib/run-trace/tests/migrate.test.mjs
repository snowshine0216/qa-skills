// Migration applier — I/O boundary against a real temp output tree.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanOutputRoot, applyMigration } from '../migrate.mjs'
import { planMigration } from '../migrationPlan.mjs'
import { listRuns, readLatestPointer } from '../runRegistry.mjs'

const SKILL = 'qa-plan-orchestrator'

let mainRoot
let outputRoot

function seedFlatRun(name, runJson, files = {}) {
  const dir = join(outputRoot, name)
  mkdirSync(join(dir, 'context'), { recursive: true })
  if (runJson) writeFileSync(join(dir, 'run.json'), JSON.stringify(runJson, null, 2))
  for (const [relative, body] of Object.entries(files)) {
    writeFileSync(join(dir, relative), body)
  }
  return dir
}

beforeEach(() => {
  mainRoot = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-migrate-')))
  outputRoot = join(mainRoot, 'output', SKILL)
  mkdirSync(outputRoot, { recursive: true })
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

function migrate() {
  const plan = planMigration(scanOutputRoot({ outputRoot }))
  return { plan, report: applyMigration({ outputRoot, mainRoot, skill: SKILL, plan }) }
}

describe('scanOutputRoot', () => {
  it('reads identity out of each run.json', () => {
    seedFlatRun('BCIN-8194', { run_key: 'bd9fc994-d048', started_at: '2026-07-24T08:46:16.281Z', finalized_at: '2026-07-24T13:23:42.037Z' })
    expect(scanOutputRoot({ outputRoot })).toEqual([{
      name: 'BCIN-8194',
      runKey: 'bd9fc994-d048',
      startedAt: '2026-07-24T08:46:16.281Z',
      finalizedAt: '2026-07-24T13:23:42.037Z',
      hasRunJson: true,
      runJsonReadFailure: null,
      alreadyMigrated: false,
    }])
  })

  it('flags a directory that already has a runs/ subtree as migrated', () => {
    mkdirSync(join(outputRoot, 'BCIN-8194', 'runs'), { recursive: true })
    expect(scanOutputRoot({ outputRoot })[0].alreadyMigrated).toBe(true)
  })

  it('records a missing run.json without inventing identity', () => {
    seedFlatRun('fix', null)
    expect(scanOutputRoot({ outputRoot })[0])
      .toMatchObject({ name: 'fix', hasRunJson: false, runKey: null, runJsonReadFailure: null })
  })

  // ABSENT and UNREADABLE were one answer here, and this module's downstream
  // note says "no run.json" — the exact sentence migrationPlan's own header
  // warns sends the next reader to a file that is present and healthy.
  it('separates a run.json that is present but truncated from one that is absent', () => {
    seedFlatRun('BCIN-8194', null)
    writeFileSync(join(outputRoot, 'BCIN-8194', 'run.json'), '{"run_key": "bd9f')

    const [entry] = scanOutputRoot({ outputRoot })
    expect(entry.hasRunJson).toBe(true)
    expect(entry.runKey).toBeNull()
    expect(entry.runJsonReadFailure).toContain('not parsable JSON')
    expect(entry.runJsonReadFailure).toContain('run.json')
  })

  it.skipIf(process.getuid?.() === 0)('separates an unreadable run.json from an absent one', () => {
    const dir = seedFlatRun('BCIN-8194', { run_key: 'k', started_at: '2026-07-24T08:46:16.281Z' })
    chmodSync(join(dir, 'run.json'), 0o000)
    try {
      const [entry] = scanOutputRoot({ outputRoot })
      expect(entry.hasRunJson).toBe(true)
      expect(entry.runJsonReadFailure).toBe('EACCES')
    } finally {
      chmodSync(join(dir, 'run.json'), 0o600)
    }
  })

  // The whole cost of the distinction: what the operator is told to go fix.
  it('plans an unreadable run.json as unreadable, not as one that does not exist', () => {
    seedFlatRun('BCIN-8194', null)
    writeFileSync(join(outputRoot, 'BCIN-8194', 'run.json'), '{"run_key": "bd9f')

    const [move] = planMigration(scanOutputRoot({ outputRoot })).moves
    expect(move.idSource).toBe('directory_name')
    expect(move.idReason).toBe('unreadable_run_json')
  })

  it('returns an empty list for a missing output root', () => {
    expect(scanOutputRoot({ outputRoot: join(mainRoot, 'nope') })).toEqual([])
  })
})

describe('applyMigration', () => {
  it('moves a feature directory INTO ITSELF at <feature>/runs/<run-id>', () => {
    seedFlatRun('BCIN-8194',
      { run_key: 'bd9fc994-d048', started_at: '2026-07-24T08:46:16.281Z', finalized_at: '2026-07-24T13:23:42.037Z' },
      { 'qa_plan_final.md': 'PLAN BODY' })

    migrate()

    const runDir = join(outputRoot, 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994')
    expect(existsSync(runDir)).toBe(true)
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toBe('PLAN BODY')
    expect(existsSync(join(runDir, 'context'))).toBe(true)
  })

  it('preserves file bytes exactly', () => {
    const body = 'a b\nline2\n'
    seedFlatRun('BCIN-1', { run_key: 'aaaa1111', started_at: '2026-01-01T00:00:00Z', finalized_at: '2026-01-01T01:00:00Z' }, { 'x.md': body })
    migrate()
    expect(readFileSync(join(outputRoot, 'BCIN-1', 'runs', '20260101T000000Z-aaaa1111', 'x.md'), 'utf8')).toBe(body)
  })

  it('lands the two same-key snapshots side by side under ONE feature', () => {
    seedFlatRun('BCED-4819', { run_key: '29ec4c98-4547', started_at: '2026-05-26T04:45:05.112Z', finalized_at: '2026-05-26T09:29:40.736Z' }, { 'marker.txt': 'CONTINUED' })
    seedFlatRun('BCED-4819-pre-rerun-backup', { run_key: '29ec4c98-4547', started_at: '2026-05-26T04:45:05.112Z', finalized_at: '2026-05-26T06:47:14.726Z' }, { 'marker.txt': 'SNAPSHOT' })

    const { report } = migrate()

    const runsRoot = join(outputRoot, 'BCED-4819', 'runs')
    expect(readdirSync(runsRoot).sort()).toEqual(['20260526T044505Z-29ec4c98', '20260526T044505Z-29ec4c98-r2'])
    expect(readFileSync(join(runsRoot, '20260526T044505Z-29ec4c98', 'marker.txt'), 'utf8')).toBe('CONTINUED')
    expect(readFileSync(join(runsRoot, '20260526T044505Z-29ec4c98-r2', 'marker.txt'), 'utf8')).toBe('SNAPSHOT')
    expect(report.snapshotGroups).toHaveLength(1)
    expect(report.snapshotGroups[0].sameIdentity).toBe(true)
  })

  it('leaves a non-feature directory exactly where it was', () => {
    seedFlatRun('create', { run_key: 'e3b0033c', started_at: '2026-04-21T02:20:22.987Z', finalized_at: null }, { 'keep.txt': 'UNTOUCHED' })
    const { report } = migrate()
    expect(readFileSync(join(outputRoot, 'create', 'keep.txt'), 'utf8')).toBe('UNTOUCHED')
    expect(existsSync(join(outputRoot, 'create', 'runs'))).toBe(false)
    expect(report.skipped.map((s) => s.name)).toContain('create')
  })

  it('writes the latest pointer for each feature that has a finalized run', () => {
    seedFlatRun('BCIN-8194', { run_key: 'bd9fc994', started_at: '2026-07-24T08:46:16.281Z', finalized_at: '2026-07-24T13:23:42.037Z' })
    migrate()
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: 'BCIN-8194' })).toBe('20260724T084616Z-bd9fc994')
  })

  it('leaves an unfinalized feature with no latest pointer', () => {
    seedFlatRun('BCED-4945', { run_key: '50060382', started_at: '2026-04-08T05:04:53.127Z', finalized_at: null })
    migrate()
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: 'BCED-4945' })).toBe('')
    expect(listRuns({ runsRoot: join(outputRoot, 'BCED-4945', 'runs') }).runs).toHaveLength(1)
  })

  it('leaves the tree untouched under dryRun and reports what it would do', () => {
    seedFlatRun('BCIN-8194', { run_key: 'bd9fc994', started_at: '2026-07-24T08:46:16.281Z', finalized_at: '2026-07-24T13:23:42.037Z' }, { 'qa_plan_final.md': 'PLAN' })
    const plan = planMigration(scanOutputRoot({ outputRoot }))
    const report = applyMigration({ outputRoot, mainRoot, skill: SKILL, plan, dryRun: true })

    expect(report.dryRun).toBe(true)
    expect(report.moved).toEqual([])
    expect(report.wouldMove).toHaveLength(1)
    expect(existsSync(join(outputRoot, 'BCIN-8194', 'qa_plan_final.md'))).toBe(true)
    expect(existsSync(join(outputRoot, 'BCIN-8194', 'runs'))).toBe(false)
  })

  it('leaves no staging directory behind', () => {
    seedFlatRun('BCIN-1', { run_key: 'aaaa1111', started_at: '2026-01-01T00:00:00Z', finalized_at: '2026-01-01T01:00:00Z' })
    seedFlatRun('BCIN-2', { run_key: 'bbbb2222', started_at: '2026-01-02T00:00:00Z', finalized_at: '2026-01-02T01:00:00Z' })
    migrate()
    expect(readdirSync(outputRoot).filter((n) => n.startsWith('.'))).toEqual([])
  })

  it('is idempotent — a second pass is a no-op, not a re-nesting', () => {
    seedFlatRun('BCIN-8194', { run_key: 'bd9fc994', started_at: '2026-07-24T08:46:16.281Z', finalized_at: '2026-07-24T13:23:42.037Z' }, { 'qa_plan_final.md': 'PLAN' })
    migrate()
    const { report } = migrate()

    expect(report.moved).toEqual([])
    expect(report.skipped.map((s) => s.reason)).toEqual(['already_migrated'])
    expect(existsSync(join(outputRoot, 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994', 'runs'))).toBe(false)
    expect(readFileSync(join(outputRoot, 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994', 'qa_plan_final.md'), 'utf8')).toBe('PLAN')
  })

  it('migrates a whole realistic tree in one pass', () => {
    seedFlatRun('BCIN-8337', { run_key: '52d8abcd', started_at: '2026-07-12T02:46:42.760Z', finalized_at: '2026-07-15T06:13:57.482Z' })
    seedFlatRun('BCIN-8337.legacy-20260712-r1', { run_key: '52d8abcd', started_at: '2026-07-12T02:46:42.760Z', finalized_at: '2026-07-12T05:21:30.681Z' })
    seedFlatRun('BCIN-8337-acceptance-20260715', null)
    seedFlatRun('BCIN-8337-prefix-baseline-20260712', { run_key: '5eef7b94', started_at: '2026-07-07T07:23:55.114Z', finalized_at: '2026-07-07T09:17:21.580Z' })
    seedFlatRun('fix', null)

    const { report } = migrate()

    expect(readdirSync(join(outputRoot, 'BCIN-8337', 'runs')).sort()).toEqual([
      '20260707T072355Z-5eef7b94',
      '20260712T024642Z-52d8abcd',
      '20260712T024642Z-52d8abcd-r2',
      'legacy-BCIN-8337-acceptance-20260715',
    ])
    expect(readdirSync(outputRoot).sort()).toEqual(['BCIN-8337', 'fix'])
    expect(report.moved).toHaveLength(4)
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: 'BCIN-8337' })).toBe('20260712T024642Z-52d8abcd')
  })
})
