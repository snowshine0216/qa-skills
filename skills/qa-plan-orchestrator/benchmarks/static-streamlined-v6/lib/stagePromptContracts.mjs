export const ARTIFACT_IDENTITY_TOKEN = '{{ARTIFACT_IDENTITY_JSON}}'

const IDENTITY = '__V6_ARTIFACT_IDENTITY__'
const SOURCE_REF_FORM = 'sources/<snapshot-relative-path>#<locator>'
const SOURCE_REF = 'sources/context/jira_issue_BCIN-8194.md#AC-1'
const coordinate = {
  coordinate_id: 'COORD-001', risk_ids: ['RISK-001'], source_refs: [SOURCE_REF],
  declared_interactions: [], boundary_values: [],
}
const ledgerCoordinate = {
  ...coordinate, disposition: 'covered', scenario_ids: ['S-001'],
  execution_route: 'Library', observable_oracle: 'The saved state is visible',
}
const finding = {
  finding_id: 'FIND-001', severity: 'important', source_refs: [SOURCE_REF],
  ledger_refs: ['COORD-001'], requested_change: 'Retain executable coverage',
  closure_checks: [
    { type: 'scenario_exists', scenario_id: 'S-001' },
    { type: 'ledger_binding_exists', coordinate_id: 'COORD-001', scenario_id: 'S-001' },
    { type: 'source_ref_exists', source_ref: SOURCE_REF },
    { type: 'matrix_row_covered', coordinate_id: 'COORD-001' },
    { type: 'journey_chain_exists', scenario_id: 'S-001' },
    { type: 'text_contains', text: 'saved state' },
  ],
}

const json = (shape) => JSON.stringify(shape, null, 2)
  .replace(JSON.stringify(IDENTITY), ARTIFACT_IDENTITY_TOKEN)
const markdown = (heading) => `<!-- artifact_identity: ${ARTIFACT_IDENTITY_TOKEN} -->\n# ${heading}`
const audit = (responsibilities) => ({
  artifact_identity: IDENTITY,
  audit_package_schema_version: 1,
  responsibilities,
})
const checkpoint = {
  artifact_identity: IDENTITY, checkpoint_review_schema_version: 1,
  publish_authorization: 'not_requested_benchmark', evidence_completeness: [],
  risk_waiver_ownership: [], residual_blockers: [], publish_readiness_findings: [],
}

const ARTIFACTS = Object.freeze({
  'coverage_spine.json': {
    artifact_identity: IDENTITY, coverage_spine_schema_version: 1,
    coordinates: [coordinate],
    risks: [{
      risk_id: 'RISK-001', priority: 'P1', statement: 'The saved state can be lost',
      source_refs: [SOURCE_REF],
    }],
  },
  'coverage_spine.md': markdown('Coverage spine projection'),
  'coverage_ledger.json': {
    artifact_identity: IDENTITY, coverage_ledger_schema_version: 1,
    coordinates: [ledgerCoordinate], risks: [{ risk_id: 'RISK-001', scenario_ids: ['S-001'] }],
  },
  'coverage_ledger.md': markdown('Coverage ledger projection'),
  'matrix_coverage.json': {
    artifact_identity: IDENTITY, matrix_coverage_schema_version: 1, coordinate_ids: ['COORD-001'],
  },
  'qa_plan_draft.md': markdown('Evidence-backed QA plan draft'),
  'draft_validation.json': {
    artifact_identity: IDENTITY, draft_validation_schema_version: 1, violations: [],
  },
  'audit_package.json': audit({
    coverage: { status: 'blocking', findings: [finding] },
    xf: { status: 'pass', findings: [] },
    checkpoint: { status: 'pass', findings: [] },
    quality: { status: 'pass', findings: [] },
  }),
  'audit_package.md': markdown('Unified audit projection'),
  'coverage_xf_audit.json': audit({
    coverage: { status: 'blocking', findings: [finding] },
    xf: { status: 'pass', findings: [] },
  }),
  'coverage_xf_audit.md': markdown('Coverage and XF audit projection'),
  'checkpoint_quality_audit.json': audit({
    checkpoint: { status: 'blocking', findings: [finding] },
    quality: { status: 'pass', findings: [] },
  }),
  'checkpoint_quality_audit.md': markdown('Checkpoint and quality audit projection'),
  'checkpoint_review.json': checkpoint,
  'qa_plan_final_candidate.md': markdown('Evidence-backed final QA plan candidate'),
  'finding_resolutions.json': {
    artifact_identity: IDENTITY, finding_resolutions_schema_version: 1,
    resolutions: [{
      finding_id: 'FIND-001', status: 'resolved',
      final_plan_sections: ['Coverage Draft'], scenario_ids: ['S-001'],
    }],
  },
  'final_validation.json': {
    artifact_identity: IDENTITY, final_validation_schema_version: 1, violations: [],
  },
})

const OUTPUTS = Object.freeze({
  coverage_spine: ['coverage_spine.json', 'coverage_spine.md'],
  coverage_package: ['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json', 'qa_plan_draft.md'],
  coverage_ledger: ['coverage_ledger.json', 'coverage_ledger.md', 'matrix_coverage.json'],
  canonical_draft: ['qa_plan_draft.md', 'draft_validation.json'],
  unified_audit: ['audit_package.json', 'audit_package.md', 'checkpoint_review.json'],
  coverage_xf_audit: ['coverage_xf_audit.json', 'coverage_xf_audit.md'],
  checkpoint_quality_audit: ['checkpoint_quality_audit.json', 'checkpoint_quality_audit.md', 'checkpoint_review.json'],
  final_refactor: ['qa_plan_final_candidate.md', 'finding_resolutions.json', 'final_validation.json'],
})

const COMMON_RULES = [
  'The shapes below are normative minimum root serializations, not naming suggestions. Use every shown root field exactly; do not alias any field.',
  'Every JSON root MUST contain the exact artifact_identity object shown. Every Markdown artifact MUST start with the exact shown identity comment and then contain a non-empty body.',
  `Every source_refs entry MUST be a non-empty string exactly in the form ${SOURCE_REF_FORM}; replace both bracketed terms with an actual frozen snapshot-relative path and locator, and never emit an anchor object.`,
]
const RULES = Object.freeze({
  coverage_spine: [
    'coordinates MUST contain at least one row. Each row requires non-empty coordinate_id, risk_ids, and source_refs arrays plus declared_interactions and boundary_values arrays (the last two may be empty).',
    'risks MUST contain at least one row. Each row requires non-empty risk_id, statement, and source_refs. priority MUST be exactly one of: P0 | P1 | P2 | P3.',
    'The only spine root names are coordinates and risks; authoritative_coordinates and risk_catalog are forbidden aliases.',
  ],
  ledger: [
    'coverage_ledger.json coordinates and risks MUST both be non-empty. disposition MUST be exactly one of: covered | not_applicable | deferred | blocked.',
    'Every coordinate requires coordinate_id, disposition, source_refs, risk_ids, scenario_ids, declared_interactions, boundary_values, execution_route, and observable_oracle. Every array field is required; source_refs is non-empty.',
    'Every risk requires non-empty risk_id and a scenario_ids array. matrix_coverage.json coordinate_ids MUST be non-empty, unique strings and equal the deterministic inventory before final verification.',
  ],
  audit: [
    'Each shown responsibility object is required exactly once and in the shown order. status MUST be exactly pass | blocking; findings MUST be an array and may be empty.',
    'Every finding requires non-empty finding_id, severity, source_refs, ledger_refs, requested_change, and closure_checks. source_refs, ledger_refs, and closure_checks MUST be non-empty.',
    'closure_checks.type MUST be exactly scenario_exists | ledger_binding_exists | source_ref_exists | matrix_row_covered | journey_chain_exists | text_contains, with the type-specific fields shown.',
  ],
  checkpoint: [
    'checkpoint_review.json publish_authorization MUST equal not_requested_benchmark. evidence_completeness, risk_waiver_ownership, residual_blockers, and publish_readiness_findings are required arrays and may be empty.',
  ],
  validation: [
    'draft_validation.json and final_validation.json require their shown schema version and a violations array, which may be empty.',
    'finding_resolutions.json requires a resolutions array, which may be empty. Every row requires non-empty finding_id, final_plan_sections, and scenario_ids; status MUST equal resolved.',
  ],
  plan: [
    'qa_plan_draft.md and qa_plan_final_candidate.md MUST replace the sample body with the committed boilerplate: exact canonical headings, populated scenarios, source-family audit rows, stable IDs, and the six-column Unicode-arrow Journey Synthesis Table.',
  ],
})

const rulesFor = (responsibility) => [
  ...COMMON_RULES,
  ...(['coverage_spine'].includes(responsibility) ? RULES.coverage_spine : []),
  ...(['coverage_package', 'coverage_ledger'].includes(responsibility) ? RULES.ledger : []),
  ...(['unified_audit', 'coverage_xf_audit', 'checkpoint_quality_audit'].includes(responsibility) ? RULES.audit : []),
  ...(['unified_audit', 'checkpoint_quality_audit'].includes(responsibility) ? RULES.checkpoint : []),
  ...(['canonical_draft', 'final_refactor'].includes(responsibility) ? RULES.validation : []),
  ...(['coverage_package', 'canonical_draft', 'final_refactor'].includes(responsibility) ? RULES.plan : []),
]

const renderArtifact = (name) => {
  const shape = typeof ARTIFACTS[name] === 'string' ? ARTIFACTS[name] : json(ARTIFACTS[name])
  return `BEGIN EXACT OUTPUT: ${name}\n${shape}\nEND EXACT OUTPUT: ${name}`
}

export function stagePromptContract(responsibility) {
  const outputs = OUTPUTS[responsibility]
  if (!outputs) throw new Error(`unknown responsibility prompt contract: ${responsibility}`)
  return [...rulesFor(responsibility).map((rule) => `- ${rule}`), '', ...outputs.map(renderArtifact)].join('\n\n')
}
