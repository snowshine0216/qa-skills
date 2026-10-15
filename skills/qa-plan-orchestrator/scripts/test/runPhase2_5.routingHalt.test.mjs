import { tempDir, seedRun, writeShard, validSpine, runPhase, out, readTask } from './clarification/routingHalt.fixtures.mjs'
import { seedEmptySourcePacket, resumeEmptySpineReview } from './spineEvidence/fixtures/emptySourcePacket.mjs'
// The phase-2.5 DECISION gate (ADR 0025, plan Item 1) — supersedes ADR 0014's
// G4 parity-signal predicate and every tier behavior this file used to pin.
//
// Three superseded behaviors are deliberately gone, and their absence is pinned
// here rather than left untested:
//   1. The G4 halt fired only when "parity signals" appeared in the evidence.
//      With no inference there is nothing to guess: an un-mapped feature simply
//      halts, parity-looking or not (~100% first-run halt, ADR 0025 §1).
//   2. A refine re-entry into an already-finalized plan DEGRADED the halt to a
//      warning and proceeded on a guess. Revision 10 deletes that escape: the
//      only way through is a COMPLETE valid task answer (self-heal); otherwise
//      the prior spine is retained and the run halts.
//   3. preserveConfirmedRouting / type_unconfirmed — a run now either decides or
//      halts, so there is no low-confidence guess left to preserve or flag.
import { describe, it, expect } from 'vitest'

import { writeFileSync, readFileSync } from 'node:fs'

import { join } from 'node:path'

// A spine that satisfies v1 shape + every v2 taxonomy axis, so a run reaches
// PHASE_2_5_COMPLETE without a live resolver dispatch.

// Every subprocess run gets its OWN shard dir: phase 2.5 persists decided
// answers as a matter of course, so without this the committed shards accrete
// test features (they did — 20 stray shards before the isolation guard landed).

describe('the decision gate halts any feature with no complete decided answer', () => {

  it('exits 5 and prints the halt block when nothing is declared and no shard exists', () => {
    const dir = tempDir('p25-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9999', { feature_summary: 'Advanced feature', jira_labels: [] })
    const res = runPhase('BCIN-9999', dir, mapDir)
    expect(out(res)).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(res.status).toBe(5)
    expect(readFileSync(join(dir, 'halt_phase2_5.md'), 'utf8')).toContain('HALT_ROUTING_UNCONFIRMED')
    expect(readTask(dir)).toMatchObject({
      current_phase: 'phase_2_5_coverage_spine',
      overall_status: 'blocked',
    })
    const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'))
    expect(run.blocking_issues).toHaveLength(1)
  })

  it('halts a feature with NO parity signals in its evidence (the deleted G4 predicate)', () => {
    const dir = tempDir('p25-nosignal-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9995', { feature_summary: 'Some feature', jira_labels: [] })
    writeFileSync(join(dir, 'context', 'jira_issue_BCIN-9995.md'), 'Adds a new column chooser to the grid editor.')
    const res = runPhase('BCIN-9995', dir, mapDir)
    expect(res.status).toBe(5)
    expect(out(res)).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
  })

  it('halts without writing a decision shard or inferred feature type', () => {
    const dir = tempDir('p25-nowrite-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9993', { feature_summary: 'Advanced feature', jira_labels: [] })
    expect(runPhase('BCIN-9993', dir, mapDir).status).toBe(5)
    expect(() => readFileSync(join(mapDir, 'BCIN-9993.json'), 'utf8')).toThrow()
    expect(readTask(dir).feature_type).toBeUndefined()
  })

  it('halts on an unparseable declaration rather than degrading to undecided prose matching', () => {
    const dir = tempDir('p25-prose-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9992', { feature_summary: 'Advanced feature', jira_labels: [] })
    // Gap 1's verified false positive: this decided `enhancement` under the old
    // unanchored substring matcher.
    const res = runPhase('BCIN-9992', dir, mapDir, { FQPO_FEATURE_TYPE: 'this is not an enhancement' })
    expect(res.status).not.toBe(0)
    expect(out(res)).toMatch(/T0_DECLARATION_UNPARSEABLE/)
  })
})

describe('the decision gate halts any feature with no complete decided answer', () => {

  it('halts a required decision that carries no legacy_reference and no usable association', () => {
    const dir = tempDir('p25-noref-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9991', { feature_summary: 'Advanced feature', jira_labels: [] })
    const res = runPhase('BCIN-9991', dir, mapDir, { FQPO_FEATURE_TYPE: 'parity-port' })
    expect(res.status).toBe(5)
    expect(out(res)).toContain('DECISION_REQUIRED_WITHOUT_REFERENCE')
  })

  it('halts on a corrupt shard instead of adopting it (Gap 1: T1 copied feature_type verbatim)', () => {
    const dir = tempDir('p25-corrupt-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9990', { feature_summary: 'Advanced feature', jira_labels: [] })
    writeShard(mapDir, 'BCIN-9990', { feature_type: 'parity-map', legacy_reference: 'x' })
    const res = runPhase('BCIN-9990', dir, mapDir)
    expect(res.status).not.toBe(0)
    expect(out(res)).toMatch(/PARITY_MAP_INVALID_FEATURE_TYPE|HALT_ROUTING_UNCONFIRMED/)
  })
})

describe('ask-once: a declaration decides, persists, and suppresses the next halt', () => {

  it('does NOT halt when the declaration channel carries a complete answer', () => {
    const dir = tempDir('p25b-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9989', { feature_summary: 'Advanced feature', jira_labels: [] })
    const res = runPhase('BCIN-9989', dir, mapDir, { FQPO_FEATURE_TYPE: 'parity of Developer' })
    expect(out(res)).not.toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(res.status).not.toBe(5)
  })

  it('persists the decided answer BEFORE phase 7, and a re-run with the env UNSET decides from disk', () => {
    const dir = tempDir('p25-askonce-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9988', { feature_summary: 'Advanced feature', jira_labels: [] })
    const first = runPhase('BCIN-9988', dir, mapDir, { FQPO_FEATURE_TYPE: 'feature_type=enhancement legacy_reference=Legacy Editor Sorting' })
    expect(first.status).not.toBe(5)

    const shard = JSON.parse(readFileSync(join(mapDir, 'BCIN-9988.json'), 'utf8'))
    expect(shard.entry).toMatchObject({
      feature_type: 'enhancement',
      legacy_reference: 'Legacy Editor Sorting',
      capability_applicability: 'required',
    })

    // Second run, declaration channel EMPTY — resolves from the shard, no halt.
    const second = runPhase('BCIN-9988', dir, mapDir)
    expect(second.status).not.toBe(5)
    expect(out(second)).not.toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
  }, 45000)

  it('stamps both decision fields on the task and never a type_unconfirmed guess', () => {
    const dir = tempDir('p25-stamp-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9987', { feature_summary: 'Advanced feature', jira_labels: [] })
    // A pre-existing valid spine so the phase reaches its saveState — this test
    // is about what gets stamped, not about resolver dispatch.
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify(validSpine('BCIN-9987')))
    seedEmptySourcePacket(dir, 'BCIN-9987')
    const res = resumeEmptySpineReview(() => runPhase('BCIN-9987', dir, mapDir, { FQPO_FEATURE_TYPE: 'net-new' }), 'BCIN-9987')
    expect(out(res)).toContain('PHASE_2_5_COMPLETE')
    const task = readTask(dir)
    expect(task).toMatchObject({ feature_type: 'net-new', capability_applicability: 'not-applicable' })
    expect(task.type_unconfirmed).toBeUndefined()
  })
})

describe('ask-once: a declaration decides, persists, and suppresses the next halt', () => {

  it('a declaration overrides and re-persists a conflicting stale shard', () => {
    const dir = tempDir('p25-correct-')
    const mapDir = tempDir('p25-map-')
    seedRun(dir, 'BCIN-9986', { feature_summary: 'Advanced feature', jira_labels: [] })
    writeShard(mapDir, 'BCIN-9986', { feature_type: 'parity-port', legacy_reference: 'Old Surface', capability_applicability: 'required' })
    runPhase('BCIN-9986', dir, mapDir, { FQPO_FEATURE_TYPE: 'feature_type=net-new' })
    const shard = JSON.parse(readFileSync(join(mapDir, 'BCIN-9986.json'), 'utf8'))
    expect(shard.entry).toMatchObject({ feature_type: 'net-new', capability_applicability: 'not-applicable' })
  })
})

// Revision 10 — there is NO undecided refine escape. The old behavior (degrade
// the halt to a warning and proceed on a guess) is exactly how a finalized plan
// could keep resolving spines without anyone ever answering the question.
