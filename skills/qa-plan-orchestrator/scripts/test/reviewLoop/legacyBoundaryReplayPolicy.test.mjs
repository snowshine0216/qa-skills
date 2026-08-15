import { describe, expect, it } from 'vitest'
import {
  isLegacyBoundaryReplay,
  shouldCertifyPhase5a,
} from '../../lib/reviewLoop/legacyBoundaryReplayPolicy.mjs'

describe('legacy Phase 5a boundary replay policy', () => {
  const task = {
    review_transition: { action: 'revalidate_current' },
    rerun_active_for_phase: 'phase5a',
    legacy_review_backedge_migration: { schema_version: 1, status: 'normalized' },
  }

  it('recognizes only the normalized one-time replay boundary', () => {
    expect(isLegacyBoundaryReplay(task)).toBe(true)
    expect(isLegacyBoundaryReplay({ ...task, rerun_active_for_phase: '' })).toBe(false)
    expect(isLegacyBoundaryReplay({ ...task, legacy_review_backedge_migration: { schema_version: 1, status: 'boundary_revalidated' } })).toBe(false)
  })

  it('certifies a valid replay even when the preserved legacy delta did not advance', () => {
    expect(shouldCertifyPhase5a(task, { action: 'self_loop' })).toBe(true)
    expect(shouldCertifyPhase5a({}, { action: 'self_loop' })).toBe(false)
    expect(shouldCertifyPhase5a({}, { action: 'advance' })).toBe(true)
  })
})
