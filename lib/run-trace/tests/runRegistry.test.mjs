// Run registry — I/O boundary, exercised against real temp directories.
//
// The load-bearing assertion here is that `mkdir(dir, { recursive: false })`,
// not the run-id string, is the uniqueness authority. The id demonstrably
// collides on two real pairs in output/qa-plan-orchestrator (see runId.test.mjs),
// so mint MUST survive minting twice from identical inputs.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listRuns, mintRunDir, readLatestPointer, writeLatestPointer } from '../runRegistry.mjs'

const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'

let mainRoot
let runsRoot

function seedRun(runId, runJson) {
  const dir = join(runsRoot, runId)
  mkdirSync(dir, { recursive: true })
  if (runJson !== undefined) writeFileSync(join(dir, 'run.json'), JSON.stringify(runJson))
  return dir
}

beforeEach(() => {
  mainRoot = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-registry-')))
  runsRoot = join(mainRoot, 'output', SKILL, FEATURE, 'runs')
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

describe('mintRunDir', () => {
  it('creates <runs>/<run-id> and returns both id and directory', () => {
    const minted = mintRunDir({ runsRoot, startedAt: '2026-07-24T08:46:16.281Z', runKey: 'bd9fc994-d048-4602' })
    expect(minted.runId).toBe('20260724T084616Z-bd9fc994')
    expect(minted.runDir).toBe(join(runsRoot, '20260724T084616Z-bd9fc994'))
    expect(existsSync(minted.runDir)).toBe(true)
  })

  it('creates the runs root on the way if it does not exist yet', () => {
    expect(existsSync(runsRoot)).toBe(false)
    mintRunDir({ runsRoot, startedAt: '2026-07-24T08:46:16.281Z', runKey: 'bd9fc994' })
    expect(existsSync(runsRoot)).toBe(true)
  })

  it('SURVIVES an id collision: identical run_key AND started_at mint two distinct dirs', () => {
    // Exactly the BCED-4819 / BCED-4819-pre-rerun-backup case.
    const args = { runsRoot, startedAt: '2026-05-26T04:45:05.112Z', runKey: '29ec4c98-4547-4108' }
    const first = mintRunDir(args)
    const second = mintRunDir(args)
    const third = mintRunDir(args)

    expect(first.runId).toBe('20260526T044505Z-29ec4c98')
    expect(second.runId).toBe('20260526T044505Z-29ec4c98-r2')
    expect(third.runId).toBe('20260526T044505Z-29ec4c98-r3')
    expect(new Set([first.runDir, second.runDir, third.runDir]).size).toBe(3)
  })

  it('never touches the contents of an existing colliding run', () => {
    const args = { runsRoot, startedAt: '2026-05-26T04:45:05.112Z', runKey: '29ec4c98' }
    const first = mintRunDir(args)
    writeFileSync(join(first.runDir, 'qa_plan_final.md'), 'BASELINE')
    mintRunDir(args)
    expect(readFileSync(join(first.runDir, 'qa_plan_final.md'), 'utf8')).toBe('BASELINE')
  })

  it('gives up with a named error rather than looping forever', () => {
    const args = { runsRoot, startedAt: '2026-05-26T04:45:05.112Z', runKey: '29ec4c98', maxRevisions: 3 }
    mintRunDir(args)
    mintRunDir(args)
    mintRunDir(args)
    expect(() => mintRunDir(args)).toThrow(/RUN_ID_EXHAUSTED/)
  })
})

describe('listRuns', () => {
  it('returns an empty list and no error when the runs root does not exist', () => {
    expect(listRuns({ runsRoot })).toEqual({ runs: [], error: null })
  })

  // The pair, and the whole reason for it: `[]` for a directory that could not
  // be opened reads as "this feature has no runs", which is blindness reported
  // as emptiness — the one failure this layer exists to remove. ENOENT is not
  // blindness; it is the answer.
  it.skipIf(process.getuid?.() === 0)('reports an unreadable runs root instead of an empty list', () => {
    seedRun('20260724T084616Z-bd9fc994', { finalized_at: null })
    chmodSync(runsRoot, 0o000)
    try {
      const { runs, error } = listRuns({ runsRoot })
      expect(runs).toEqual([])
      expect(error).toContain('EACCES')
      expect(error).toContain(runsRoot)
    } finally {
      chmodSync(runsRoot, 0o755)
    }
  })

  it('reads run_key, started_at and finalized_at from each run.json', () => {
    seedRun('20260724T084616Z-bd9fc994', {
      run_key: 'bd9fc994-d048-4602-9910-4ff36c64d078',
      started_at: '2026-07-24T08:46:16.281Z',
      finalized_at: '2026-07-24T13:23:42.037Z',
    })
    const [run] = listRuns({ runsRoot }).runs
    expect(run).toMatchObject({
      runId: '20260724T084616Z-bd9fc994',
      runKey: 'bd9fc994-d048-4602-9910-4ff36c64d078',
      startedAt: '2026-07-24T08:46:16.281Z',
      finalizedAt: '2026-07-24T13:23:42.037Z',
      hasRunJson: true,
    })
  })

  it('reports a run dir with no run.json as unfinalized rather than skipping it', () => {
    seedRun('20260726T010203Z-cafe0001')
    const [run] = listRuns({ runsRoot }).runs
    expect(run.hasRunJson).toBe(false)
    expect(run.finalizedAt).toBeNull()
  })

  it('reports a run whose run.json is corrupt as unfinalized rather than throwing', () => {
    const dir = seedRun('20260726T010204Z-cafe0002')
    writeFileSync(join(dir, 'run.json'), '{ truncated')
    const [run] = listRuns({ runsRoot }).runs
    expect(run.finalizedAt).toBeNull()
    expect(run.runJsonReadable).toBe(false)
  })

  it('ignores files and the latest pointer, listing only directories', () => {
    seedRun('20260724T084616Z-bd9fc994', { finalized_at: null })
    writeFileSync(join(runsRoot, 'README.txt'), 'not a run')
    expect(listRuns({ runsRoot }).runs.map((r) => r.runId)).toEqual(['20260724T084616Z-bd9fc994'])
  })

  it('sorts deterministically by run id so callers never depend on readdir order', () => {
    seedRun('20260726T010203Z-cafe0001', { finalized_at: null })
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: null })
    seedRun('20260524T120000Z-bbbb1111', { finalized_at: null })
    const ids = listRuns({ runsRoot }).runs.map((r) => r.runId)
    expect(ids).toEqual(['20260101T000000Z-aaaa0000', '20260524T120000Z-bbbb1111', '20260726T010203Z-cafe0001'])
    expect(listRuns({ runsRoot }).runs.map((r) => r.runId)).toEqual(ids)
  })

  it('lists a migrated legacy directory whose name is not a minted run id', () => {
    seedRun('legacy-fix', { finalized_at: null })
    expect(listRuns({ runsRoot }).runs.map((r) => r.runId)).toEqual(['legacy-fix'])
  })
})

describe('latest pointer', () => {
  it('round-trips through a plain pointer FILE beside runs/, not a symlink', () => {
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260724T084616Z-bd9fc994' })
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE }))
      .toBe('20260724T084616Z-bd9fc994')
  })

  it('writes the pointer beside runs/, so it never enumerates as a run', () => {
    seedRun('20260724T084616Z-bd9fc994', { finalized_at: '2026-07-24T13:23:42.037Z' })
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260724T084616Z-bd9fc994' })
    expect(existsSync(join(mainRoot, 'output', SKILL, FEATURE, 'latest'))).toBe(true)
    expect(listRuns({ runsRoot }).runs.map((r) => r.runId)).toEqual(['20260724T084616Z-bd9fc994'])
  })

  it('returns empty when no pointer has been written — a run is not "latest" until it finalizes', () => {
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE })).toBe('')
  })

  it('overwrites the pointer on a later finalize', () => {
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260101T000000Z-aaaa0000' })
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260724T084616Z-bd9fc994' })
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE })).toBe('20260724T084616Z-bd9fc994')
  })

  it('tolerates trailing whitespace a hand edit may leave behind', () => {
    mkdirSync(join(mainRoot, 'output', SKILL, FEATURE), { recursive: true })
    writeFileSync(join(mainRoot, 'output', SKILL, FEATURE, 'latest'), '  20260724T084616Z-bd9fc994  \n')
    expect(readLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE })).toBe('20260724T084616Z-bd9fc994')
  })
})
