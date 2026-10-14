import { tempDir, seedRun, writeShard, runPhase, out, readTask } from './routingHalt.fixtures.mjs'

import { describe, it, expect } from 'vitest'

import { writeFileSync, readFileSync } from 'node:fs'

import { join } from 'node:path'

describe('finalized refine re-entry self-heals ONLY from a complete valid task answer', () => {
  const finalizedTask = (extra) => ({
    feature_summary: 'Advanced feature', jira_labels: [],
    current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
    ...extra,
  })
  const seedFinalized = (dir, featureId, extra) => {
    seedRun(dir, featureId, finalizedTask(extra))
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))
  }
  it('proceeds when the task carries a complete valid answer (no halt, no re-prompt)', () => {
    const dir = tempDir('p25-heal-')
    const mapDir = tempDir('p25-map-')
    seedFinalized(dir, 'BCIN-9985', { feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable' })
    const res = runPhase('BCIN-9985', dir, mapDir)
    expect(res.status, out(res)).not.toBe(5)
    expect(out(res)).not.toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    expect(readTask(dir)).toMatchObject({ feature_type: 'enhancement', capability_applicability: 'not-applicable' })
  })

  it('HALTS (never degrades to a warning) when the finalized task has no answer at all', () => {
    const dir = tempDir('p25-nobypass-')
    const mapDir = tempDir('p25-map-')
    seedFinalized(dir, 'BCIN-9998', {})
    const before = readFileSync(join(dir, 'coverage_spine.json'), 'utf8')
    const res = runPhase('BCIN-9998', dir, mapDir)
    expect(res.status).toBe(5)
    expect(out(res)).toMatch(/^HALT_ROUTING_UNCONFIRMED$/m)
    // The prior spine is retained byte-for-byte while durable halt state is written.
    expect(readFileSync(join(dir, 'coverage_spine.json'), 'utf8')).toBe(before)
  })

  it('does NOT heal from a superseded low-confidence guess (type_unconfirmed)', () => {
    const dir = tempDir('p25-guess-')
    const mapDir = tempDir('p25-map-')
    seedFinalized(dir, 'BCIN-9996', { feature_type: 'enhancement', type_unconfirmed: true })
    const res = runPhase('BCIN-9996', dir, mapDir)
    expect(res.status).toBe(5)
    expect(out(res)).toContain('TASK_TYPE_UNCONFIRMED')
  })

  it('does NOT heal a required answer whose legacy_reference is missing', () => {
    const dir = tempDir('p25-healnoref-')
    const mapDir = tempDir('p25-map-')
    seedFinalized(dir, 'BCIN-9994', { feature_type: 'parity-port', legacy_reference: null, capability_applicability: 'required' })
    const res = runPhase('BCIN-9994', dir, mapDir)
    expect(res.status).toBe(5)
    expect(out(res)).toContain('DECISION_REQUIRED_WITHOUT_REFERENCE')
  })
})

describe('finalized refine re-entry self-heals ONLY from a complete valid task answer', () => {
  const finalizedTask = (extra) => ({
    feature_summary: 'Advanced feature', jira_labels: [],
    current_phase: 'phase_7_finalization', return_to_phase: 'phase2_5',
    ...extra,
  })
  const seedFinalized = (dir, featureId, extra) => {
    seedRun(dir, featureId, finalizedTask(extra))
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify({ feature_key: featureId, dimensions: [], platform_matrix: [] }))
  }
  it('a valid shard beats task self-heal (disk is the durable answer)', () => {
    const dir = tempDir('p25-shardwins-')
    const mapDir = tempDir('p25-map-')
    seedFinalized(dir, 'BCIN-9984', { feature_type: 'enhancement', capability_applicability: 'not-applicable' })
    writeShard(mapDir, 'BCIN-9984', { feature_type: 'net-new', capability_applicability: 'not-applicable' })
    const res = runPhase('BCIN-9984', dir, mapDir)
    expect(res.status, out(res)).not.toBe(5)
    expect(readTask(dir).feature_type).toBe('net-new')
  })
})
