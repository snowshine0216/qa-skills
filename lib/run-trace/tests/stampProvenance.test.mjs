import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  stampStartProvenance, stampFinalizeProvenance, describeManagedRun, describeRunLayout, pointLatestAtRun,
} from '../stampProvenance.mjs'
import { readLatestPointer } from '../runRegistry.mjs'

let mainRoot

function setVersion(value) {
  writeFileSync(join(mainRoot, 'VERSION'), `${value}\n`)
}

// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

beforeEach(() => {
  mainRoot = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-stamp-')))
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: mainRoot, timeout: GIT_TIMEOUT_MS })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: mainRoot, timeout: GIT_TIMEOUT_MS })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: mainRoot, timeout: GIT_TIMEOUT_MS })
  setVersion('0.15.49')
  execFileSync('git', ['add', '-A'], { cwd: mainRoot, timeout: GIT_TIMEOUT_MS })
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: mainRoot, timeout: GIT_TIMEOUT_MS })
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

describe('stampStartProvenance', () => {
  it('stamps version, git sha and flags onto run.json', () => {
    const run = { run_key: 'abc' }
    stampStartProvenance(run, { mainRoot, argv: ['BCIN-8194', '--dry-run'] })
    expect(run.version_at_start).toBe('0.15.49')
    expect(run.git_sha).toMatch(/^[0-9a-f]{40}$/)
    expect(run.flags).toEqual(['--dry-run'])
    expect(run.run_key).toBe('abc')
  })

  it('degrades to null rather than failing the run when VERSION is unreadable', () => {
    rmSync(join(mainRoot, 'VERSION'))
    const run = {}
    expect(() => stampStartProvenance(run, { mainRoot, argv: [] })).not.toThrow()
    expect(run.version_at_start).toBeNull()
  })
})

describe('stampFinalizeProvenance', () => {
  it('records no drift when VERSION did not move', () => {
    const run = {}
    stampStartProvenance(run, { mainRoot, argv: [] })
    stampFinalizeProvenance(run, { mainRoot })
    expect(run.version_at_finalize).toBe('0.15.49')
    expect(run.version_drifted).toBe(false)
  })

  it('records drift when VERSION moved FORWARD mid-run', () => {
    const run = {}
    stampStartProvenance(run, { mainRoot, argv: [] })
    setVersion('0.15.52.0')
    stampFinalizeProvenance(run, { mainRoot })
    expect(run.version_at_start).toBe('0.15.49')
    expect(run.version_at_finalize).toBe('0.15.52.0')
    expect(run.version_drifted).toBe(true)
  })

  it('records drift when VERSION moved BACKWARD — the real 2026-07-24 case', () => {
    const run = {}
    setVersion('0.15.51')
    stampStartProvenance(run, { mainRoot, argv: [] })
    setVersion('0.15.49')
    stampFinalizeProvenance(run, { mainRoot })
    expect(run.version_drifted).toBe(true)
  })
})

describe('describeManagedRun', () => {
  it('decomposes a managed run directory', () => {
    expect(describeManagedRun('/r/output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994'))
      .toEqual({
        runId: '20260724T084616Z-bd9fc994',
        feature: 'BCIN-8194',
        skill: 'qa-plan-orchestrator',
        mainRoot: '/r',
      })
  })

  it('refuses a pre-migration flat directory', () => {
    expect(describeManagedRun('/r/output/qa-plan-orchestrator/BCIN-8194')).toBeNull()
  })

  it('refuses an arbitrary FQPO_RUN_DIR override', () => {
    expect(describeManagedRun('/tmp/scratch/my-run')).toBeNull()
  })

  // Decomposition is cwd-free — same input, same answer — so a relative path
  // has no root to be relative TO, and the one this would report is
  // `dirname('output')` === '.'. That is not a root; it is the absence of one
  // dressed as an answer, and every layout consumer asserts absolute. `null` is
  // the same honest verdict the rest of this describe gives anything it cannot
  // decompose. Resolving belongs to the callers that touch the disk, which is
  // where cwd is legitimately part of the input.
  it('refuses a relative path rather than reporting "." as the main root', () => {
    expect(describeManagedRun('output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994')).toBeNull()
    expect(describeManagedRun('./output/qa-browser-test/BCIN-1/runs/run-a')).toBeNull()
    expect(describeManagedRun('../output/qa-browser-test/BCIN-1/runs/run-a')).toBeNull()
  })
})

// describeManagedRun is a thin adapter over this, so `managed` cannot disagree
// with the answer the null-returning caller sees. The reason exists so a caller
// that SKIPS work on null can say which layout expectation failed instead of
// going quiet — see reportIo.generateRunReport's durable record.
describe('describeRunLayout', () => {
  it('answers a null reason for a managed run directory', () => {
    const layout = describeRunLayout('/r/output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994')

    expect(layout.reason).toBeNull()
    expect(layout.managed).toEqual(describeManagedRun('/r/output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994'))
  })

  // Three DIFFERENT reasons, because the three cases call for different
  // responses: a relative path is a caller mistake to fix, a missing runs/
  // parent is a pre-migration directory to migrate, and a directory outside
  // output/ is an override working as intended. One shared "not a managed run"
  // would collapse all three into the same unactionable line.
  it.each([
    ['output/qa-browser-test/BCIN-1/runs/run-a', /relative/],
    ['/r/output/qa-plan-orchestrator/BCIN-8194', /parent directory is not named 'runs'/],
    ['/tmp/scratch/runs/my-run', /no 'output' directory/],
  ])('names why %s is not a managed run', (runDir, expected) => {
    const layout = describeRunLayout(runDir)

    expect(layout.managed).toBeNull()
    expect(layout.reason).toMatch(expected)
    // The path it was asked about, so a reason read out of a log names the
    // input to change rather than only the rule that rejected it.
    expect(layout.reason).toContain(runDir)
  })

  // The drift guard. Every fixture above is asserted twice — once through the
  // adapter, once through the full answer — so a future edit cannot make one
  // report managed while the other reports a reason.
  it.each([
    '/r/output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994',
    'output/qa-browser-test/BCIN-1/runs/run-a',
    '/r/output/qa-plan-orchestrator/BCIN-8194',
    '/tmp/scratch/runs/my-run',
    '/tmp/scratch/my-run',
    '',
    null,
  ])('agrees with describeManagedRun about %s', (runDir) => {
    const layout = describeRunLayout(runDir)

    expect(layout.managed).toEqual(describeManagedRun(runDir))
    expect(layout.reason === null).toBe(layout.managed !== null)
  })
})

describe('pointLatestAtRun', () => {
  it('writes the pointer for a managed run', () => {
    const runDir = join(mainRoot, 'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994')
    mkdirSync(runDir, { recursive: true })
    expect(pointLatestAtRun(runDir)).toMatchObject({ feature: 'BCIN-8194' })
    expect(readLatestPointer({ mainRoot, skill: 'qa-plan-orchestrator', feature: 'BCIN-8194' }))
      .toBe('20260724T084616Z-bd9fc994')
  })

  it('writes NOTHING for an unmanaged run dir — an override must not claim latest', () => {
    const runDir = join(mainRoot, 'scratch')
    mkdirSync(runDir, { recursive: true })
    expect(pointLatestAtRun(runDir)).toBeNull()
    expect(existsSync(join(runDir, 'latest'))).toBe(false)
  })

  // This function writes, so cwd is legitimately part of its input and it
  // resolves before decomposing. Without that, a relative runDir decomposes to
  // null and the pointer is skipped SILENTLY — indistinguishable at the one call
  // site (phase7PlanPromotion) from "this run was an FQPO_RUN_DIR override",
  // which is the one case that SHOULD be skipped.
  it('writes the pointer for a managed run named by a path relative to cwd', () => {
    const runId = '20260724T084616Z-cccccccc'
    mkdirSync(join(mainRoot, 'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', runId), { recursive: true })

    const restore = process.cwd()
    process.chdir(mainRoot)
    try {
      const relative = join('output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', runId)
      expect(pointLatestAtRun(relative)).toMatchObject({ feature: 'BCIN-8194', runId })
    } finally {
      process.chdir(restore)
    }

    expect(readLatestPointer({ mainRoot, skill: 'qa-plan-orchestrator', feature: 'BCIN-8194' })).toBe(runId)
  })
})
