// Immutable state defaults for task.json/run.json (Batch 4 extraction from workflowState.mjs).
//
// These functions define the default shape of a fresh task/run and the small mutation
// helpers (appendAdvisory/appendBypassAuditLog) that grow their capped log arrays. Every
// field here is part of the on-disk schema — see
// scripts/test/workflowState.stateRoundTrip.test.mjs for the byte-compatibility pin.
import { nowIso } from '../../../../../lib/json-io.mjs'

export const DEFAULT_SUPPORTING_ISSUE_POLICY = 'context_only_no_defect_analysis'
export const DEFAULT_DEEP_RESEARCH_POLICY = 'tavily_first_confluence_second'
export const DEFAULT_DEEP_RESEARCH_TOPICS = []

export function nowCompactTimestamp() {
  return nowIso().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z').replace('T', '_')
}

// The round/disk-round/attempt counters, grouped since they are a single contiguous block
// inside defaultTask's returned shape — kept together to hold defaultTask under 50 lines.
function buildRoundAndAttemptDefaults() {
  return {
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    phase1_attempts: 0,
    phase3_attempts: 0,
    phase4a_attempts: 0,
    phase4b_attempts: 0,
    phase5a_attempts: 0,
    phase5b_attempts: 0,
    phase6_attempts: 0,
  }
}

export function defaultTask(featureId, runKey) {
  const timestamp = nowIso()
  return {
    feature_id: featureId,
    primary_feature_id: featureId,
    seed_confluence_url: null,
    seed_figma_url: null,
    provided_figma_frames_manifest: null,
    provisional: [],
    feature_summary: null,
    confluence_page_title: null,
    supporting_issue_keys: [],
    supporting_issue_policy: DEFAULT_SUPPORTING_ISSUE_POLICY,
    deep_research_policy: DEFAULT_DEEP_RESEARCH_POLICY,
    deep_research_topics: [],
    supporting_summary_required: false,
    request_fulfillment_required: true,
    request_requirements: [],
    request_materials: [],
    request_commands: [],
    run_key: runKey,
    overall_status: 'not_started',
    current_phase: null,
    report_state: 'FRESH',
    selected_mode: null,
    requested_source_families: ['jira'],
    completed_source_families: [],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    ...buildRoundAndAttemptDefaults(),
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: timestamp,
    updated_at: timestamp,
  }
}

/**
 * Append an advisory to run.advisories (capped at 100 entries per run).
 * Each advisory is { phaseId, validator, message, ts }.
 */
export function appendAdvisory(run, phaseId, validator, message) {
  if (!Array.isArray(run.advisories)) run.advisories = []
  if (run.advisories.length >= 100) return
  run.advisories.push({ phaseId, validator, message, ts: nowIso() })
}

/**
 * Append a bypass audit entry to run.bypass_audit_log (capped at 50 entries per run).
 * Each entry is { phase_id, finding_id, reviewer_id, reason, timestamp }.
 */
export function appendBypassAuditLog(run, phaseId, findingId, reviewerId, reason) {
  if (!Array.isArray(run.bypass_audit_log)) run.bypass_audit_log = []
  if (run.bypass_audit_log.length >= 50) return
  run.bypass_audit_log.push({
    phase_id: phaseId,
    finding_id: findingId,
    reviewer_id: reviewerId,
    reason: reason,
    timestamp: nowIso()
  })
}

function defaultWikiGenerationState() {
  return {
    status: 'not_started',
    reason: null,
    error: null,
    manifest_path: null,
    llm_output_path: null,
    article_snapshot_path: null,
    article_sha256: null,
    article_title: null,
    canonical_article_path: null,
    started_at: null,
    pending_at: null,
    completed_at: null,
    recovered_from_legacy_pending: false,
  }
}

export function defaultRun(runKey) {
  const timestamp = nowIso()
  return {
    run_key: runKey,
    started_at: timestamp,
    updated_at: timestamp,
    runtime_setup_generated_at: null,
    wiki_knowledge_loaded_at: null,
    wiki_knowledge_article_count: 0,
    wiki_knowledge_slugs: [],
    data_fetched_at: null,
    artifact_index_generated_at: null,
    coverage_ledger_generated_at: null,
    draft_generated_at: null,
    review_completed_at: null,
    refactor_completed_at: null,
    finalized_at: null,
    wiki_generation: defaultWikiGenerationState(),
    notification_pending: false,
    supporting_context_generated_at: null,
    deep_research_generated_at: null,
    deep_research_fallback_used: false,
    request_fulfillment_generated_at: null,
    has_supporting_artifacts: false,
    spawn_history: [],
    request_execution_log: [],
    unsatisfied_request_requirements: [],
    validation_history: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    eval_fixture_provenance: {
      eval_fixture_mode: false,
      excluded_issue_types: [],
      supporting_issue_policy: DEFAULT_SUPPORTING_ISSUE_POLICY,
    },
  }
}

export function createInitialTaskState(featureId) {
  return defaultTask(featureId, 'run-0')
}

export function applyFigmaUrlSeed(task, figmaUrl) {
  const trimmed = String(figmaUrl ?? '').trim()
  if (!trimmed) return task
  if (task.seed_figma_url) return task
  return { ...task, seed_figma_url: trimmed }
}
