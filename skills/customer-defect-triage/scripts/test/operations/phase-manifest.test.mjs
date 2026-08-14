import { describe, expect, it } from 'vitest'
import {
  completePhase, createPhaseManifest, nextPhase, PHASE_ORDER, startPhase, stopPhase,
} from '../../lib/operations/phase-manifest.mjs'

describe('phase manifest', () => {
  it('binds the fixed versioned phase order', () => {
    expect(PHASE_ORDER).toEqual([
      'acquire_lease_bind_bundle',
      'reconcile_prior',
      'ingest_jira',
      'replay_state',
      'emit_manifests_or_stop',
      'resume_validate_decide',
      'reduce_projection_plan',
      'finalize_completeness',
      'publish_release_outbox',
      'reconcile_delivery_release_lease',
    ])
    const manifest = createPhaseManifest({ runId: 'run-1', versionBundleId: 'bundle-1' })
    expect(manifest.schemaVersion).toBe('customer-defect-triage/phase-manifest/v1')
    expect(manifest.phases.map((phase) => phase.id)).toEqual([...PHASE_ORDER])
    expect(nextPhase(manifest)).toBe('acquire_lease_bind_bundle')
  })

  it('advances only after a terminal record and can stop at emit', () => {
    const started = startPhase(createPhaseManifest({ runId: 'run-1', versionBundleId: 'b' }), PHASE_ORDER[0])
    const completed = completePhase(started, PHASE_ORDER[0])
    expect(nextPhase(completed)).toBe('reconcile_prior')
    let current = completed
    for (const id of PHASE_ORDER.slice(1, 5)) current = completePhase(startPhase(current, id), id)
    const stopped = stopPhase(current, 'emit_manifests_or_stop', 'awaiting_outer_orchestrator')
    expect(stopped.phases.find((phase) => phase.id === 'emit_manifests_or_stop').status)
      .toBe('stopped')
    expect(nextPhase(stopped)).toBe('resume_validate_decide')
  })
})
