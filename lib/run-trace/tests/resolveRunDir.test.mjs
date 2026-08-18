// Composition of paths + registry + resolution against real temp trees.
// `now` and `newRunKey` are injected so mint is deterministic here; production
// passes the clock and randomUUID.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveRunDir, resolveLatestRunDir, resolveLatestRunDirIn, RunResolutionError } from '../resolveRunDir.mjs'
import { writeLatestPointer } from '../runRegistry.mjs'
import { REFUSAL } from '../runResolution.mjs'

const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'

let mainRoot
let runsRoot
let clock

function ctx(extra = {}) {
  return {
    skill: SKILL,
    feature: FEATURE,
    mainRoot,
    env: {},
    now: () => clock.shift(),
    newRunKey: () => `key${clock.length}0000-rest`,
    ...extra,
  }
}

function seedRun(runId, runJson) {
  const dir = join(runsRoot, runId)
  mkdirSync(dir, { recursive: true })
  if (runJson !== undefined) writeFileSync(join(dir, 'run.json'), JSON.stringify(runJson))
  return dir
}

beforeEach(() => {
  mainRoot = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-resolve-')))
  runsRoot = join(mainRoot, 'output', SKILL, FEATURE, 'runs')
  clock = ['2026-07-24T08:46:16.281Z', '2026-07-25T09:00:00.000Z', '2026-07-26T10:00:00.000Z']
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

describe('fresh dispatch', () => {
  it('mints a run under <feature>/runs/<run-id>', () => {
    const resolved = resolveRunDir(ctx())
    expect(resolved.action).toBe('mint')
    expect(resolved.runDir).toBe(join(runsRoot, resolved.runId))
    expect(existsSync(resolved.runDir)).toBe(true)
  })

  it('TWO fresh dispatches yield two distinct dirs and leave the first untouched', () => {
    const first = resolveRunDir(ctx())
    writeFileSync(join(first.runDir, 'qa_plan_final.md'), 'FIRST RUN PLAN')
    // The first run must be finalized, else a fresh start is refused (below).
    writeFileSync(join(first.runDir, 'run.json'), JSON.stringify({ finalized_at: '2026-07-24T13:23:42Z' }))

    const second = resolveRunDir(ctx())
    expect(second.runDir).not.toBe(first.runDir)
    expect(readFileSync(join(first.runDir, 'qa_plan_final.md'), 'utf8')).toBe('FIRST RUN PLAN')
    expect(existsSync(join(second.runDir, 'qa_plan_final.md'))).toBe(false)
  })
})

describe('--resume', () => {
  it('reuses the unique unfinalized run instead of minting', () => {
    const first = resolveRunDir(ctx())
    const resumed = resolveRunDir(ctx({ resume: true }))
    expect(resumed.action).toBe('reuse')
    expect(resumed.runDir).toBe(first.runDir)
  })

  it('refuses when nothing is unfinalized', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    expect(() => resolveRunDir(ctx({ resume: true }))).toThrow(RunResolutionError)
    try {
      resolveRunDir(ctx({ resume: true }))
    } catch (error) {
      expect(error.code).toBe(REFUSAL.NOTHING_TO_RESUME)
    }
  })

  it('refuses and lists BOTH when two runs are unfinalized', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: null })
    seedRun('20260202T000000Z-bbbb1111', { finalized_at: null })
    try {
      resolveRunDir(ctx({ resume: true }))
      throw new Error('expected a refusal')
    } catch (error) {
      expect(error.code).toBe(REFUSAL.AMBIGUOUS_RESUME)
      expect(error.message).toContain('20260101T000000Z-aaaa0000')
      expect(error.message).toContain('20260202T000000Z-bbbb1111')
      expect(error.message).toContain('--run-id')
    }
  })
})

describe('fresh start over an unfinalized run', () => {
  it('REFUSES and prints the exact resume command', () => {
    resolveRunDir(ctx())
    try {
      resolveRunDir(ctx())
      throw new Error('expected a refusal')
    } catch (error) {
      expect(error.code).toBe(REFUSAL.UNFINALIZED_RUN_EXISTS)
      expect(error.message).toContain(`bash skills/${SKILL}/scripts/run.sh ${FEATURE} --resume`)
    }
  })

  it('leaves the half-finished run exactly as it was', () => {
    const first = resolveRunDir(ctx())
    writeFileSync(join(first.runDir, 'partial.md'), 'HALF DONE')
    expect(() => resolveRunDir(ctx())).toThrow()
    expect(readFileSync(join(first.runDir, 'partial.md'), 'utf8')).toBe('HALF DONE')
  })
})

describe('attach policy', () => {
  it('attaches to the in-flight run with no --resume flag', () => {
    const first = resolveRunDir(ctx())
    expect(resolveRunDir(ctx({ policy: 'attach' })).runDir).toBe(first.runDir)
  })

  it('mints when nothing is in flight', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    expect(resolveRunDir(ctx({ policy: 'attach' })).action).toBe('mint')
  })
})

// The WRITE path is where a blinded listing does damage: minting beside a run
// it could not see forks the record, and that is the failure this whole seam
// was built to stop. `mintRunDir` would die of EACCES here anyway — this turns
// an anonymous errno into the named refusal every other refusal on this path
// already gets.
describe('a runs root that cannot be listed', () => {
  const blind = (body) => {
    mkdirSync(runsRoot, { recursive: true })
    chmodSync(runsRoot, 0o000)
    try { body() } finally { chmodSync(runsRoot, 0o755) }
  }

  it.skipIf(process.getuid?.() === 0)('refuses by name rather than minting a second run', () => {
    blind(() => {
      expect(() => resolveRunDir(ctx())).toThrow(RunResolutionError)
      expect(() => resolveRunDir(ctx())).toThrow(/RUNS_ROOT_UNREADABLE/)
    })
  })

  it.skipIf(process.getuid?.() === 0)('names the errno so the operator knows it is a chmod, not a missing run', () => {
    blind(() => {
      expect(() => resolveRunDir(ctx({ resume: true }))).toThrow(/EACCES/)
      expect(() => resolveRunDir(ctx({ resume: true }))).not.toThrow(/NOTHING_TO_RESUME/)
    })
  })
})

describe('FQPO_RUN_DIR override', () => {
  it('names an explicit directory, bypassing minting entirely', () => {
    const explicit = join(mainRoot, 'somewhere', 'else')
    const resolved = resolveRunDir(ctx({ env: { FQPO_RUN_DIR: explicit }, overrideEnvVar: 'FQPO_RUN_DIR' }))
    expect(resolved.action).toBe('override')
    expect(resolved.runDir).toBe(explicit)
    expect(existsSync(explicit)).toBe(true)
  })

  it('cannot collide with a managed run, even with an unfinalized run present', () => {
    resolveRunDir(ctx())
    const explicit = join(mainRoot, 'elsewhere')
    expect(() => resolveRunDir(ctx({ env: { FQPO_RUN_DIR: explicit }, overrideEnvVar: 'FQPO_RUN_DIR' }))).not.toThrow()
  })

  it('is ignored when the override env var is not named by the caller', () => {
    const resolved = resolveRunDir(ctx({ env: { FQPO_RUN_DIR: '/tmp/nope' } }))
    expect(resolved.action).toBe('mint')
  })
})

describe('resolveLatestRunDir (read path)', () => {
  it('follows the latest pointer', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    seedRun('20260202T000000Z-bbbb1111', { finalized_at: '2026-02-02T01:00:00Z' })
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260101T000000Z-aaaa0000' })
    expect(resolveLatestRunDir({ skill: SKILL, feature: FEATURE, mainRoot, env: {} }))
      .toBe(join(runsRoot, '20260101T000000Z-aaaa0000'))
  })

  it('falls back to the newest FINALIZED run when no pointer exists', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    seedRun('20260202T000000Z-bbbb1111', { finalized_at: '2026-02-02T01:00:00Z' })
    seedRun('20260303T000000Z-cccc2222', { finalized_at: null })
    expect(resolveLatestRunDir({ skill: SKILL, feature: FEATURE, mainRoot, env: {} }))
      .toBe(join(runsRoot, '20260202T000000Z-bbbb1111'))
  })

  it('ignores a pointer to a run that no longer exists and falls back', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260909T000000Z-pruned00' })
    expect(resolveLatestRunDir({ skill: SKILL, feature: FEATURE, mainRoot, env: {} }))
      .toBe(join(runsRoot, '20260101T000000Z-aaaa0000'))
  })

  it('falls back to the pre-migration flat directory so read consumers keep working', () => {
    const flat = join(mainRoot, 'output', SKILL, FEATURE)
    mkdirSync(flat, { recursive: true })
    writeFileSync(join(flat, 'qa_plan_final.md'), 'LEGACY')
    expect(resolveLatestRunDir({ skill: SKILL, feature: FEATURE, mainRoot, env: {} })).toBe(flat)
  })

  it('returns empty when the feature is unknown', () => {
    expect(resolveLatestRunDir({ skill: SKILL, feature: 'BCIN-0000', mainRoot, env: {} })).toBe('')
  })
})

describe('resolveLatestRunDirIn (explicit output root — qa-summary / publish.sh)', () => {
  const outputRoot = () => join(mainRoot, 'output', SKILL)

  it('follows the latest pointer', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    writeLatestPointer({ mainRoot, skill: SKILL, feature: FEATURE, runId: '20260101T000000Z-aaaa0000' })
    expect(resolveLatestRunDirIn({ outputRoot: outputRoot(), feature: FEATURE }))
      .toBe(join(runsRoot, '20260101T000000Z-aaaa0000'))
  })

  it('falls back to the newest finalized run', () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    seedRun('20260202T000000Z-bbbb1111', { finalized_at: '2026-02-02T01:00:00Z' })
    expect(resolveLatestRunDirIn({ outputRoot: outputRoot(), feature: FEATURE }))
      .toBe(join(runsRoot, '20260202T000000Z-bbbb1111'))
  })

  it('falls back to the pre-migration flat directory', () => {
    const flat = join(outputRoot(), FEATURE)
    mkdirSync(flat, { recursive: true })
    writeFileSync(join(flat, 'qa_plan_final.md'), 'LEGACY')
    expect(resolveLatestRunDirIn({ outputRoot: outputRoot(), feature: FEATURE })).toBe(flat)
  })

  it('returns empty for an unknown feature', () => {
    expect(resolveLatestRunDirIn({ outputRoot: outputRoot(), feature: 'BCIN-0000' })).toBe('')
  })

  it('accepts a configured planner root that is not the canonical output tree', () => {
    const custom = join(mainRoot, 'elsewhere', 'plans')
    mkdirSync(join(custom, FEATURE, 'runs', '20260101T000000Z-aaaa0000'), { recursive: true })
    writeFileSync(join(custom, FEATURE, 'runs', '20260101T000000Z-aaaa0000', 'run.json'), JSON.stringify({ finalized_at: '2026-01-01T01:00:00Z' }))
    expect(resolveLatestRunDirIn({ outputRoot: custom, feature: FEATURE }))
      .toBe(join(custom, FEATURE, 'runs', '20260101T000000Z-aaaa0000'))
  })
})

describe('managed checkout refusal', () => {
  it('refuses to mint when mainRoot sits under a Grok managed prefix', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'run-trace-managed-'))
    const managed = join(sandbox, '.grok', 'worktrees', 'repo', 'clone')
    try {
      expect(() => resolveRunDir(ctx({ mainRoot: managed }))).toThrow(/MAIN_ROOT_MANAGED_CHECKOUT/)
      expect(existsSync(join(managed, 'output'))).toBe(false)
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })

  it('mints when QA_SKILLS_MAIN_ROOT points at a temp non-managed sandbox', () => {
    const resolved = resolveRunDir({
      skill: SKILL,
      feature: FEATURE,
      env: { QA_SKILLS_MAIN_ROOT: mainRoot },
      now: () => clock.shift(),
      newRunKey: () => `key${clock.length}0000-rest`,
    })
    expect(resolved.action).toBe('mint')
    expect(resolved.runDir.startsWith(join(mainRoot, 'output', SKILL, FEATURE, 'runs'))).toBe(true)
    expect(existsSync(resolved.runDir)).toBe(true)
  })

  it('honours the override env var even when that directory is under a managed prefix', () => {
    const managed = join(tmpdir(), '.grok', 'worktrees', 'repo', 'clone')
    const explicit = join(managed, 'explicit-run')
    const resolved = resolveRunDir(ctx({
      mainRoot: managed,
      env: { QA_BROWSER_RUN_DIR: explicit },
      overrideEnvVar: 'QA_BROWSER_RUN_DIR',
    }))
    expect(resolved.action).toBe('override')
    expect(resolved.runDir).toBe(explicit)
    expect(existsSync(explicit)).toBe(true)
  })
})
