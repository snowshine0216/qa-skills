import { deepFreeze } from '../observation/schema.mjs'

export const PHASE_MANIFEST_SCHEMA = 'customer-defect-triage/phase-manifest/v1'

export const PHASE_ORDER = Object.freeze([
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

const TERMINAL = new Set(['completed', 'stopped', 'not_yet_evaluated', 'skipped'])

const phaseOf = (id) => deepFreeze({ id, status: 'pending', reason: null })

export const createPhaseManifest = ({ runId, versionBundleId } = {}) => deepFreeze({
  schemaVersion: PHASE_MANIFEST_SCHEMA,
  runId,
  versionBundleId,
  phases: PHASE_ORDER.map(phaseOf),
})

const replacePhase = (manifest, id, patch) => deepFreeze({
  ...manifest,
  phases: manifest.phases.map((phase) => (phase.id === id ? { ...phase, ...patch } : phase)),
})

export const startPhase = (manifest, id) => replacePhase(manifest, id, {
  status: 'started', reason: null,
})

export const completePhase = (manifest, id) => replacePhase(manifest, id, {
  status: 'completed', reason: null,
})

export const stopPhase = (manifest, id, reason) => replacePhase(manifest, id, {
  status: 'stopped', reason,
})

export const skipPhase = (manifest, id, reason) => replacePhase(manifest, id, {
  status: 'skipped', reason,
})

export const markNotEvaluated = (manifest, id) => replacePhase(manifest, id, {
  status: 'not_yet_evaluated', reason: 'missing_validateCompleteness',
})

export const phaseById = (manifest, id) => manifest.phases.find((phase) => phase.id === id)

export const nextPhase = (manifest) => manifest.phases.find((phase) => !TERMINAL.has(phase.status))?.id
  ?? null

export const isPhaseTerminal = (manifest, id) => TERMINAL.has(phaseById(manifest, id)?.status)
