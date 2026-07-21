// Compatibility facade (Batch 4 decomposition). workflowState.mjs used to hold every
// task.json/run.json concern in one 893-line module; that logic now lives in focused leaves
// under scripts/lib/, split along the boundaries in
// docs/2026-07-19-qa-plan-orchestrator-module-decomposition/plan.md:
//   - workflowStateDefaults.mjs      — immutable task/run defaults + advisory/bypass log growth
//   - runtimeInputNormalization.mjs  — env/CLI input parsing + eval-fixture provenance policy
//   - requestRequirements.mjs        — request-fulfillment materials/commands/requirements
//   - requestRequirementBuilders.mjs — per-category requirement builders (private helpers)
//   - requestModel.mjs               — apply/merge the request-fulfillment model onto a task
//   - phaseOrder.mjs                 — PHASE_ORDER + phase-past/round-accounting primitives
//   - draftDiscovery.mjs             — on-disk draft discovery + report-state classification
//   - runStateIO.mjs                 — loadState/saveState and run-dir path resolution
//
// This file re-exports the full original public surface so every existing import path
// (production, tests, and the dynamic imports elsewhere in this skill) keeps working
// unchanged. Do not remove this facade — that is Batch 9's job. New code should import from
// the physical home above, not through this file.
import { readJson, writeJson, fileExists, nowIso } from '../../../../../lib/json-io.mjs'

export { PHASE_ORDER, isActiveStatus, isPhasePast, getNextPhaseRound } from './phaseOrder.mjs'

export {
  DEFAULT_SUPPORTING_ISSUE_POLICY,
  DEFAULT_DEEP_RESEARCH_POLICY,
  DEFAULT_DEEP_RESEARCH_TOPICS,
  nowCompactTimestamp,
  defaultTask,
  appendAdvisory,
  appendBypassAuditLog,
  defaultRun,
  createInitialTaskState,
  applyFigmaUrlSeed,
} from './workflowStateDefaults.mjs'

export {
  normalizeRequestedSourceFamilies,
  parseExcludedIssueTypes,
  buildEvalFixtureProvenance,
  normalizeIssueKeys,
} from './runtimeInputNormalization.mjs'

export { applyRequestModel, buildRequestFulfillmentModel } from './requestModel.mjs'

export { updateLatestDraftMetadata, syncTaskDraftState, classifyReportState } from './draftDiscovery.mjs'

export {
  getSkillRoot,
  ensureRunDirs,
  loadState,
  saveState,
  resolveRunPaths,
  resolveDefaultRunDir,
  resolveLegacyRunDir,
} from './runStateIO.mjs'

// Re-export from shared lib for backward compatibility
export { readJson, writeJson, fileExists, nowIso }
