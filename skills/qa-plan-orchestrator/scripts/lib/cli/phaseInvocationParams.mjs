// PURE: the resolved parameters a phase was invoked with.
//
// The counterpart to phaseDeclaredIo. That module answers "which files does
// this phase touch"; this one answers "which arguments produced those files".
// Both were needed before a phase could be reproduced from its own trace: a
// `phase4a` io row naming a shard draft says nothing about which round it was,
// which drafting mode was in force, or whether the xf audit was enabled.
//
// THE ALLOWLIST IS A REDACTION BOUNDARY, NOT A TIDINESS PREFERENCE. trace.jsonl
// is append-only and lands in a run directory that is copied, attached to
// reports and read by later sessions. A credential written into it once cannot
// be unwritten. So the env surface is an explicit list of behaviour-changing
// flags, never `process.env` swept and filtered: a denylist leaks the first
// variable nobody thought to exclude, and FQPO_CDP_URL — whose query string can
// carry a live devtools session token — is exactly that variable.
//
// AN ABSENT VALUE STAYS ABSENT. Recording `feature_type: null` renders a row
// saying the feature type was measured and found empty, which is a stronger and
// different claim than the field not being there. Same rule as schema.mjs's
// `unmeasurable`, applied by omission because the parameter table is rendered
// key by key.
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { ROUND_TRACKED_PHASES } from '../promptDrafting/phasePaths.mjs'

/**
 * The env flags that change what a phase DOES, and are safe to write to an
 * append-only file that outlives the run.
 *
 * Deliberately excluded, each for its own reason:
 *   FQPO_CDP_URL                 the query string can carry a session token
 *   FQPO_RUN_DIR / _OUTPUT_BASE  already the run's own coordinates
 *   FQPO_RUN_FLAGS               raw CLI text may contain tokens or local paths
 *   FQPO_CANONICAL_SKILL_ROOT    a local checkout path; noise everywhere else
 *   FQPO_RUN_KEY                 already in run.json
 *   FQPO_*_MAP_DIR               local paths, and not a behaviour switch
 */
export const TRACED_ENV_FLAGS = Object.freeze([
  'FQPO_ALLOW_PROVISIONAL_UX',
  'FQPO_AUTO_SKIP_ISSUES',
  'FQPO_DESIGN_INGESTION',
  'FQPO_ENABLE_CAPABILITY_FETCH',
  'FQPO_ENABLE_SIBLING_PLANS',
  'FQPO_EXHAUSTIVE_DRAFT',
  'FQPO_FEATURE_TYPE',
  'FQPO_FORCE_FILE_ISSUES',
  'FQPO_FORCE_SIBLING_FETCH',
  'FQPO_FORCE_WIKI_COMPILE',
  'FQPO_NO_SIBLING_PLANS',
  'FQPO_SIBLING_PLANS_MODE_SOURCE',
  'FQPO_PHASE_MAX_ATTEMPTS',
  'FQPO_PROMOTE_CONSUMED_DRAFTS',
  'FQPO_REUSE_EVIDENCE_FROM',
  'FQPO_SUPPORTING_SOURCES',
  'FQPO_UX_TIER',
  'FQPO_XF_AUDIT_DISABLED_BY_CLI',
  'FQPO_XF_AUDIT_ENABLED',
  'FQPO_XF_RESERVOIR_OPTIONAL',
])

// Task fields that decide what a phase does, as opposed to what it produced.
// Round counters and draft pointers are handled separately below.
const TRACED_TASK_FIELDS = Object.freeze([
  'primary_feature_id',
  'overall_status',
  'selected_mode',
  'drafting_mode',
  'feature_type',
  'legacy_reference',
  'capability_applicability',
  'priority_budget',
  'routing_source',
  'requested_source_families',
  'supporting_issue_keys',
  'supporting_issue_policy',
  'deep_research_policy',
  'deep_research_topics',
  'return_to_phase',
  'rerun_active_for_phase',
  'latest_draft_path',
  'latest_draft_version',
  'latest_draft_phase',
  'phase4a_shards',
])

const isEmpty = (value) => value === null
  || value === undefined
  || value === ''
  || (Array.isArray(value) && value.length === 0)

// Only defined, non-empty entries. `assign` rather than a filter over the whole
// object so the key order stays the declaration order above, which is the order
// the parameter table renders in.
function pick(source, keys) {
  const picked = {}
  for (const key of keys) {
    const value = source?.[key]
    if (!isEmpty(value)) picked[key] = Array.isArray(value) ? [...value] : value
  }
  return picked
}

/**
 * Pure: `{ entry, params }` for one phase invocation.
 *
 * `entry` names what the pipeline actually invoked, not merely which phase it
 * was — a reader chasing a phase needs the call site, and `runPhase.mjs
 * phase4a` is what run.sh loops over.
 */
export function phaseInvocationParams({ phaseId, featureId, runDir, task = {}, env = {}, round = null } = {}) {
  const safeTask = task || {}
  const safeEnv = env || {}
  const tracedEnv = pick(safeEnv, TRACED_ENV_FLAGS)

  const params = {
    executing_phase: phaseId,
    ...(!isEmpty(safeTask.current_phase) ? { state_phase_before_entry: safeTask.current_phase } : {}),
    phase_id: phaseId,
    feature_id: featureId,
    run_dir: runDir,
    ...pick(safeTask, TRACED_TASK_FIELDS),
    // The round is read through the pipeline's own resolver, never recomputed —
    // a private `+ 1` here would drift from the file names the phase writes and
    // report the wrong round for the right draft.
    ...(ROUND_TRACKED_PHASES.has(phaseId) ? { round: round ?? getNextPhaseRound(safeTask, phaseId) } : {}),
    ...(Object.keys(tracedEnv).length > 0 ? { env: tracedEnv } : {}),
  }

  return { entry: `runPhase.mjs ${phaseId}`, params }
}
