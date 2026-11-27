// qa-task-metrics/v1: the per-task metrics record a skill writes at its end step (SPEC D3). Pure data.

export const SCHEMA = 'qa-task-metrics/v1'

// backfill (SPEC-contract-ext C1): history recovered from the scorecard ledger, never a live transcript.
export const COST_SOURCES = Object.freeze(['transcript', 'reported', 'backfill', 'unavailable'])
export const COST_UNAVAILABLE = 'unavailable'
export const COST_BACKFILL = 'backfill'

// Task types whose agent_verdict may be null: a review run (SPEC D4), defect-verify's batch overhead
// (SPEC-verify-metrics V2) and a backfilled shared session; none of them decides anything.
export const VERDICTLESS_TASK_TYPES = Object.freeze(['review_run', 'verify_batch', 'shared_session'])

// A backfilled session that paid several runs with no per-run split (SPEC-ledger-backfill).
export const SHARED_SESSION = 'shared_session'

export const REQUIRED_KEYS = Object.freeze([
  'schema', 'skill', 'task_id', 'run_id', 'task_type', 'model', 'harness_version', 'product_area',
  'build_id', 'platform_version', 'agent_verdict', 'reference_verdict', 'evidence', 'round_id',
  'attempt', 'attempts', 'human_intervention_minutes', 'elapsed_seconds', 'llm_cost_usd',
  'llm_cost_source', 'evaluation', 'recorded_at',
])

export const OPTIONAL_KEYS = Object.freeze(['context', 'steps'])

export const TOP_LEVEL_KEYS = Object.freeze([...REQUIRED_KEYS, ...OPTIONAL_KEYS])

export const ATTEMPT_KEYS = Object.freeze(['n', 'kind', 'started_at', 'ended_at', 'outcome', 'model', 'elapsed_seconds', 'llm_cost_usd'])
// cost_source: where this attempt's own cost came from; the record's llm_cost_source then follows costSourceOf.
// thinking_effort (SPEC-nft-tab-layout L5): the effort level(s) its session ran at; absent when unknown.
export const ATTEMPT_OPTIONAL_KEYS = Object.freeze(['cost_source', 'thinking_effort'])

// steps (SPEC-contract-ext C1): the optional per-step breakdown. Each step's cost is part of the record's.
export const STEP_KEYS = Object.freeze(['name', 'group', 'llm_cost_usd', 'tokens', 'ai_seconds', 'wall_seconds', 'machine_seconds'])
export const STEP_OPTIONAL_KEYS = Object.freeze(['phase', 'status', 'model', 'effort'])
export const STEP_GROUPS = Object.freeze(['agent', 'lane', 'subagent', 'tla', 'pbt', 'gate', 'machine', 'unrecorded'])
export const STEP_STATUSES = Object.freeze(['ok', 'failed', 'skipped', 'open'])

export const EVALUATION_KEYS = Object.freeze(['outcome_correct', 'evidence_sufficient', 'failure_category'])

// Tolerance for comparing a top-level total with the sum over attempts.
export const SUM_TOLERANCE = 1e-6
