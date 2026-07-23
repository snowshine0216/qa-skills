import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const skillMd = () => readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

describe('SKILL.md (per-unit rework)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('does not instruct callers to run bin/strategy-test-run sync-findings manually', () => {
    expect(md).not.toMatch(/strategy-test-run sync-findings/)
  })

  it('Stage 5 protocol mentions mark-object-dispatched + write-object-meta', () => {
    expect(md).toMatch(/mark-object-dispatched/)
    expect(md).toMatch(/write-object-meta/)
  })

  it('mentions the per-unit container layout', () => {
    expect(md).toMatch(/objects\/<name>\/result\.json/)
    expect(md).toMatch(/scenarios\/<id>\/result\.json/)
  })

  it('does not mention spawn_history (removed)', () => {
    expect(md).not.toMatch(/spawn_history/)
  })

  it('mentions the 2026-05-04 per-unit rework changelog', () => {
    expect(md).toMatch(/2026-05-04.*per-unit rework/i)
  })
})

// Task 18 (run-dir-sharding release): SKILL.md must describe the snapshot-based
// canonical flow — canonical directories, immutable digests, the explicit
// migration verb — and must no longer instruct the orchestrator to read the
// MUTABLE root test_progress.md at approval time (the approval manifest
// publishes an immutable derived/ snapshot instead).
describe('SKILL.md canonical run artifacts (ADR 0027)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('documents the canonical directories and the explicit migration verb', () => {
    expect(md).toMatch(/test_progress\//)
    expect(md).toMatch(/objects_to_create\//)
    expect(md).toMatch(/reviews\/test-plan\//)
    expect(md).toMatch(/migrate-run-artifacts/)
    expect(md).toMatch(/archive\/run-artifact-migration\.json/)
  })

  it('documents immutable snapshots and digest-bound approval', () => {
    expect(md).toMatch(/derived\/test_progress\.<sha256>\.md/)
    expect(md).toMatch(/digest-bound/i)
    expect(md).toMatch(/snapshot_sha256/)
  })

  it('Stage 4.5 reads the immutable snapshot, not the mutable root monolith', () => {
    expect(md).toMatch(/manifest\.snapshot_path/)
    expect(md).not.toMatch(/Read `test_progress\.md` at `manifest\.test_plan_path`/)
  })

  it('documents per-shard planner waves/rewrites and the classifier aggregate-staging caveat', () => {
    expect(md).toMatch(/resumable waves/i)
    expect(md).toMatch(/scoped\s+to the failing shard/i)
    expect(md).toMatch(/aggregate\s+staging/i)
    expect(md).toMatch(/does not make it\s+untruncatable/i)
  })

  it('states there is no --force on migration', () => {
    expect(md).toMatch(/no `--force`/i)
  })
})

// I2: the parallel lane must mark dispatch BEFORE/AT spawn, matching the serial contract.
//
// Why this is a correctness bug, not a style nit: `mark-scenario-dispatched` is what
// writes the `scenario_start` retry event. `generationFor` (runStage.mjs) computes the
// next generation as `attemptCount(id) + 1` from those events. A unit that HANGS never
// returns, so a mark placed on the return path never runs — attemptCount stays 0 and the
// "fresh generation" the timeout path redispatches into is the SAME generation. That
// defeats the attempts/<gen>/ fencing (both attempts write one container) and mints
// duplicate finding_ids, which Task 5's duplicate_target rule then resolves by
// suppressing BOTH copies AND the unrelated valid attempt-1 claim.
describe('SKILL.md Stage 6 parallel dispatch — dispatch is marked before spawn', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')
  const parallelSection = md.slice(
    md.indexOf('### Stage 6 Parallel Dispatch'),
    md.indexOf('### Stage 6 Preflight Warm-Up'),
  )

  it('has a parallel-dispatch section to check', () => {
    expect(parallelSection.length).toBeGreaterThan(500)
  })

  it('marks dispatch in the spawn step, not the commit-on-return step', () => {
    const spawnStep = parallelSection.slice(
      parallelSection.indexOf('3. **Book the attempt'),
      parallelSection.indexOf('4. **'),
    )
    const commitStep = parallelSection.slice(
      parallelSection.indexOf('4. **'),
      parallelSection.indexOf('5. **'),
    )
    expect(spawnStep).toMatch(/mark-scenario-dispatched/)
    expect(commitStep).not.toMatch(/mark-scenario-dispatched/)
  })

  it('orders mark-scenario-dispatched before write-meta in the parallel lane', () => {
    expect(parallelSection.indexOf('mark-scenario-dispatched'))
      .toBeLessThan(parallelSection.indexOf('write-meta'))
  })

  // Without the rationale on the page the next editor reads step 3/step 4 as an
  // arbitrary ordering and moves it back. Bind the test to the causal chain itself.
  it('says WHY the mark precedes the spawn, so the order is not re-sorted as cosmetic', () => {
    const spawnStep = parallelSection.slice(
      parallelSection.indexOf('3. **Book the attempt'),
      parallelSection.indexOf('4. **'),
    )
    expect(spawnStep).toMatch(/never returns/i)
    expect(spawnStep).toMatch(/attemptCount/)
    expect(spawnStep).toMatch(/same.{0,20}generation/i)
    expect(spawnStep).toMatch(/duplicate_target/)
  })
})

// Task 7 Fix Round 1 — Finding 2 (Important): staging honesty. The v3 section
// previously claimed "enforce executes v3: the sidecar is the sole source of
// coverage_execution_manifest.json" with no disclosure that live dispatch
// stops at a designed gate (Finding 1). It must instead say plainly: shadow
// is the ACTIVE Milestone-B mode; enforce validates + freezes then stops;
// live v3 dispatch is a follow-up increment gated on explicit maintainer
// approval; and it must name the already-implemented, already-tested v3
// toolkit modules so the next implementer finds them instead of re-deriving.
describe('SKILL.md Coverage Contract v3 — staging honesty (Task 7 Fix Round 1, Finding 2)', () => {
  const md = skillMd()
  const section = md.slice(
    md.indexOf('## Coverage Contract v3'),
    md.indexOf('## Canonical Run Artifacts'),
  )

  it('has the v3 section to check', () => {
    expect(section.length).toBeGreaterThan(500)
  })

  it('states shadow is the active Milestone-B mode', () => {
    expect(section).toMatch(/shadow.{0,40}(is|remains).{0,20}active Milestone-B mode/i)
  })

  it('does NOT claim enforce executes v3 live, with no disclosure', () => {
    expect(section).not.toMatch(/enforce executes v3: the sidecar is the sole source/)
  })

  it('states enforce validates and freezes the v3 manifest then stops at the designed gate', () => {
    expect(section).toMatch(/enforce.{0,300}(validates|validate).{0,120}(freezes|freeze)/is)
    expect(section).toMatch(/designed gate/i)
  })

  it('names live v3 dispatch as a follow-up increment gated on explicit maintainer approval', () => {
    expect(section).toMatch(/follow-up increment/i)
    expect(section).toMatch(/shadow.{0,5}→.{0,5}enforce approval/i)
  })

  it('names the implemented-and-tested v3 scheduling/journal/amplification/feedback modules', () => {
    for (const symbol of [
      'selectRunnableUnits',
      'propagationEventsForFailure',
      'activationEventsAfterMasterPass',
      'appendUnitEvent',
      'aggregateV3Run',
      'computeAmplificationMetrics',
      'buildFeedbackResults',
      'writeFeedbackResults',
    ]) {
      expect(section).toContain(symbol)
    }
  })
})
