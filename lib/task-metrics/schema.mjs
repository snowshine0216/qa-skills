// qa-task-metrics/v1: the per-task metrics record a skill writes at its end step (SPEC D3). Pure data.

export const SCHEMA = 'qa-task-metrics/v1'

export const COST_SOURCES = Object.freeze(['transcript', 'reported', 'unavailable'])
export const COST_UNAVAILABLE = 'unavailable'

// Task types whose agent_verdict may be null: a review run (SPEC D4) and defect-verify's batch overhead
// (SPEC-verify-metrics V2), neither of which decides anything.
export const VERDICTLESS_TASK_TYPES = Object.freeze(['review_run', 'verify_batch'])

export const REQUIRED_KEYS = Object.freeze([
  'schema', 'skill', 'task_id', 'run_id', 'task_type', 'model', 'harness_version', 'product_area',
  'build_id', 'platform_version', 'agent_verdict', 'reference_verdict', 'evidence', 'round_id',
  'attempt', 'attempts', 'human_intervention_minutes', 'elapsed_seconds', 'llm_cost_usd',
  'llm_cost_source', 'evaluation', 'recorded_at',
])

export const OPTIONAL_KEYS = Object.freeze(['context', 'steps'])

export const TOP_LEVEL_KEYS = Object.freeze([...REQUIRED_KEYS, ...OPTIONAL_KEYS])

export const ATTEMPT_KEYS = Object.freeze(['n', 'kind', 'started_at', 'ended_at', 'outcome', 'model', 'elapsed_seconds', 'llm_cost_usd'])

// steps (SPEC-contract-ext C1): the optional per-step breakdown. Each step's cost is part of the record's.
export const STEP_KEYS = Object.freeze(['name', 'group', 'llm_cost_usd', 'tokens', 'ai_seconds', 'wall_seconds', 'machine_seconds'])
export const STEP_OPTIONAL_KEYS = Object.freeze(['phase', 'status'])
export const STEP_GROUPS = Object.freeze(['agent', 'lane', 'subagent', 'tla', 'pbt', 'gate', 'machine', 'unrecorded'])
export const STEP_STATUSES = Object.freeze(['ok', 'failed', 'skipped', 'open'])

export const EVALUATION_KEYS = Object.freeze(['outcome_correct', 'evidence_sufficient', 'failure_category'])

// Tolerance for comparing a top-level total with the sum over attempts.
export const SUM_TOLERANCE = 1e-6
