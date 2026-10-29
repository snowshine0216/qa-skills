export const SCHEMA_VERSION = 'qa-clarification/v1'

export const ASKED_KINDS = Object.freeze(['requirement_gap', 'contradictory_evidence'])

export const NON_ASKING_KINDS = Object.freeze([
  'documentation_weakness',
  'exploratory_unknown',
  'execution_feasibility',
])

export const FIVE_KINDS = Object.freeze([...ASKED_KINDS, ...NON_ASKING_KINDS])

export const CORE_PROPERTIES = Object.freeze([
  'applicability',
  'precondition',
  'trigger_action',
  'affected_property',
  'expected_transition',
  'observable_oracle',
])

export const EXTRA_PROPERTIES = Object.freeze([
  'comparison',
  'provenance',
  'timing_tolerance',
  'error_recovery',
  'permissions',
  'persistence',
  'route_identity',
  'fixture_identity',
])

export const ALL_PROPERTIES = Object.freeze([...CORE_PROPERTIES, ...EXTRA_PROPERTIES])

export const STATUSES = Object.freeze([
  'open',
  'unknown',
  'rejected_question',
  'invalid',
  'accepted',
  'stale',
  'vacated',
])

export const SOURCE_KINDS = Object.freeze([
  'jira',
  'confluence',
  'figma',
  'reviewed_knowledge',
  'observation',
  'implementation',
])

export const CLOSING_SOURCE_KINDS = Object.freeze([
  'jira',
  'confluence',
  'figma',
  'reviewed_knowledge',
])

export const NON_CLOSING_SOURCE_KINDS = Object.freeze(['observation', 'implementation'])

export const EVIDENCE_ROLES = Object.freeze([
  'closing_candidate',
  'implication',
  'contradiction_context',
])

export const RESERVED_CHOICE_IDS = Object.freeze(['unknown', 'other', 'reject_question'])

export const EXPECTED_TRANSITION_RELATIONS = Object.freeze([
  'appear',
  'remain-visible',
  'hide',
  'remain-absent',
  'advance',
  'stay',
  'equal',
  'within-tolerance',
  'error',
])

export const COMPARISON_RELATIONS = Object.freeze([
  'equal',
  'subset',
  'superset',
  'compatible',
  'differs-only-in',
])

export const TIMING_UNITS = Object.freeze(['ms', 's', 'min', 'hour', 'day'])
export const TIMING_RELATIONS = Object.freeze(['within', 'at-least', 'at-most'])

export const PERSISTENCE_ACROSS = Object.freeze(['reload', 'save', 'session', 'navigate'])
export const PERSISTENCE_EXPECTATION = Object.freeze(['retain', 'reset'])

export const PERMISSIONS_EFFECTS = Object.freeze(['allow', 'deny'])

export const APPLICABILITY_DECISIONS = Object.freeze(['in_scope', 'not_applicable'])

export const SPINE_EXCLUDED_STATUSES = Object.freeze([
  'not-applicable',
  'out-of-scope',
  'deferred',
])

export const REJECT_REASON_KINDS = Object.freeze([
  'wrong_claim',
  'wrong_property',
  'must_split',
  'not_implicated',
])

export const MACHINE_OWNED_KEYS = Object.freeze([
  'question_id',
  'claim_key',
  'implicated_property',
  'kind',
  'blocking',
  'priority',
  'claim_statement',
  'question_text',
  'why_blocking',
  'coverage_coordinates',
  'evidence_refs',
  'contradiction_pairs',
  'summary_text',
  'choices',
  'recommended_choice_id',
  'recommendation_rationale',
])

export const USER_OWNED_KEYS = Object.freeze([
  'selected_choice_id',
  'other_payload',
  'decision_basis',
  'responder',
  'role',
  'answered_at',
  'reject_reason_kind',
  'split_coordinates',
  'correction_hint',
])

export const NULL_USER_FIELDS = Object.freeze(Object.fromEntries(
  USER_OWNED_KEYS.map((key) => [key, null]),
))

export const MISSING_IDENTITY = '__missing__'
