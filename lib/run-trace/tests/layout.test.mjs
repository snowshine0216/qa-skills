// Run-tree layout — PURE path algebra over an already-resolved main root.
// Separated from paths.mjs so the shape of the tree can be pinned without
// spawning git.
import { describe, it, expect } from 'vitest'
import {
  outputRootFor,
  featureRootFor,
  runsRootFor,
  latestPointerFor,
  runDirFor,
  durableRunsRootFor,
  durableFeatureRootFor,
  durableRecordFor,
} from '../layout.mjs'

const MAIN = '/repo/qa-skills'

describe('run-tree layout', () => {
  it('places the skill output root under <main-root>/output/<skill>', () => {
    expect(outputRootFor(MAIN, 'qa-plan-orchestrator')).toBe('/repo/qa-skills/output/qa-plan-orchestrator')
  })

  it('places the feature root under the skill output root', () => {
    expect(featureRootFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194'))
      .toBe('/repo/qa-skills/output/qa-plan-orchestrator/BCIN-8194')
  })

  it('places every run under <feature>/runs/', () => {
    expect(runsRootFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194'))
      .toBe('/repo/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs')
  })

  it('resolves a run dir to <feature>/runs/<run-id>', () => {
    expect(runDirFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194', '20260724T084616Z-bd9fc994'))
      .toBe('/repo/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994')
  })

  it('puts the latest pointer beside runs/, not inside it — so it never enumerates as a run', () => {
    const pointer = latestPointerFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194')
    expect(pointer).toBe('/repo/qa-skills/output/qa-plan-orchestrator/BCIN-8194/latest')
    expect(pointer.startsWith(runsRootFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194'))).toBe(false)
  })

  it('rejects a feature or skill segment that would escape the output tree', () => {
    expect(() => featureRootFor(MAIN, 'qa-plan-orchestrator', '../../etc')).toThrow(/segment/)
    expect(() => featureRootFor(MAIN, '..', 'BCIN-1')).toThrow(/segment/)
    expect(() => runDirFor(MAIN, 'qa-plan-orchestrator', 'BCIN-1', 'a/b')).toThrow(/segment/)
    expect(() => featureRootFor(MAIN, 'qa-plan-orchestrator', '')).toThrow(/segment/)
  })

  it('requires an absolute main root — a relative one would re-strand runs per-cwd', () => {
    expect(() => outputRootFor('relative/path', 'qa-plan-orchestrator')).toThrow(/absolute/)
  })
})

// R5: the durable record's requirement is DURABILITY OF LOCATION. It has to
// outlive `output/` being cleaned up and a worktree being deleted — the two
// channels that have already destroyed runs.
describe('durable record layout', () => {
  it('sits outside output/, as a sibling of it under the main root', () => {
    const record = durableRecordFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194', '20260724T084616Z-bd9fc994')

    expect(record).toBe('/repo/qa-skills/runs/qa-plan-orchestrator/BCIN-8194/20260724T084616Z-bd9fc994.json')
    expect(record.startsWith(outputRootFor(MAIN, 'qa-plan-orchestrator'))).toBe(false)
  })

  it('groups by skill then feature, so one directory listing answers "every run of this feature"', () => {
    expect(durableRunsRootFor(MAIN)).toBe('/repo/qa-skills/runs')
    expect(durableFeatureRootFor(MAIN, 'qa-plan-orchestrator', 'BCIN-8194'))
      .toBe('/repo/qa-skills/runs/qa-plan-orchestrator/BCIN-8194')
  })

  it('rejects an unsafe segment exactly as the output tree does', () => {
    expect(() => durableRecordFor(MAIN, 'qa-plan-orchestrator', 'BCIN-1', '../escape')).toThrow(/segment/)
    expect(() => durableFeatureRootFor(MAIN, '..', 'BCIN-1')).toThrow(/segment/)
    expect(() => durableRunsRootFor('relative/path')).toThrow(/absolute/)
  })
})
