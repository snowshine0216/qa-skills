const expectation = (path, owner, relocated = false) => ({ path, owner, relocated })

export const BCIN8194_ARTIFACT_EXPECTATIONS = Object.freeze([
  expectation('qa_plan_final.xmindmark', 'phase7'),
  expectation('qa_plan_final.xmind', 'phase7'),
  expectation('qa_execution_contract.json', 'phase7'),
  expectation('improvement_suggestions.md', 'phase7'),
  expectation('objects_classifier_output.md', 'phase7'),
  expectation('halt_phase5a.md', 'phase5a'),
  expectation('halt_phase7.md', 'phase7'),
  expectation('coverage_preservation_audit_phase6_r1.json', 'phase6'),
  expectation('coverage_preservation_audit_phase6_r2.json', 'phase6'),
  expectation('coverage_preservation_audit_phase6_r3.json', 'phase6'),
  expectation('context/validator_feedback_phase5a_BCIN-8194.md', 'phase5a'),
  expectation('context/risk_traceability_BCIN-8194.json', 'phase6'),
  expectation('context/phase5a_round_feedback.md', 'phase5a'),
  expectation('context/final_plan_summary_BCIN-8194.md', 'phase7'),
  expectation('context/finalization_record_BCIN-8194.md', 'phase7'),
  expectation('context/gesture_lint_BCIN-8194.md', 'phase5a'),
  expectation('context/developer_smoke_test_BCIN-8194.md', 'phase7'),
  expectation('.staging/objects-to-create/classifier-output.json.dispatch-receipt.json', 'phase7'),
  ...[1, 2, 3].flatMap((round) => [
    expectation(`context/review_delta_BCIN-8194_phase5a_r${round}.md`, 'phase5a', round === 1),
    expectation(`context/review_notes_BCIN-8194_phase5a_r${round}.md`, 'phase5a', round === 1),
    expectation(`coverage_preservation_audit_phase5a_r${round}.json`, 'phase5a', round === 1),
  ]),
])

const failure = (id, detail) => ({ id, detail })
const artifactsOf = (detail) => (Array.isArray(detail?.artifacts) ? detail.artifacts : [])
const callsOf = (detail) => (Array.isArray(detail?.llm_calls) ? detail.llm_calls : [])
const NORMAL_ORIGINS = new Set(['declared', 'producer-attributed'])
const ownerMatches = (row, owner) => (row.touched_by || []).some((touch) => (
  touch.direction === 'out' && touch.key?.startsWith(`${owner}::`)
))
const inputOwnerMatches = (row, owner) => (row.touched_by || []).some((touch) => (
  touch.direction === 'in' && touch.key?.startsWith(`${owner}::`)
))
const presentMaterial = (row, origins = NORMAL_ORIGINS) => (
  row?.present === true && row.missing !== true && origins.has(row.origin)
)
const pathEndsWith = (path, suffix) => path === suffix || path?.endsWith(`/${suffix}`)

function normalArtifactIsValid(artifacts, expected) {
  const row = artifacts.find((artifact) => artifact.rel_path === expected.path)
  return presentMaterial(row) && ownerMatches(row, expected.owner)
}

function relocationIsValid(artifacts, expected) {
  const source = artifacts.find((row) => pathEndsWith(row.path, expected.path) && row.rel_path == null)
  const destination = artifacts.find((row) => row.path === source?.relocated_to)
  return source?.origin === 'declared'
    && source.present === false
    && source.missing === false
    && source.relocation_present === true
    && source.relocated_to?.startsWith(`${source.path}.rejected-`)
    && ownerMatches(source, expected.owner)
    && presentMaterial(destination, new Set(['referenced']))
    && destination.origin === 'referenced'
    && ownerMatches(destination, expected.owner)
}

function artifactFailures(detail) {
  const artifacts = artifactsOf(detail)
  const invalid = BCIN8194_ARTIFACT_EXPECTATIONS.flatMap((expected) => {
    const valid = expected.relocated
      ? relocationIsValid(artifacts, expected)
      : normalArtifactIsValid(artifacts, expected)
    return valid
      ? []
      : [`${expected.path} -> ${expected.owner}`]
  })
  return invalid.length === 0 ? [] : [failure('requested-artifacts', invalid.join(', '))]
}

function figmaFailure(detail) {
  const frames = artifactsOf(detail).filter((row) => row.rel_path?.startsWith('context/figma_frames/'))
  const valid = frames.filter((row) => presentMaterial(row) && inputOwnerMatches(row, 'phase0'))
  return frames.length >= 12 && valid.length === frames.length
    ? []
    : [failure('phase0-figma-frames', `${valid.length}/${frames.length} supplied frames are Phase 0 inputs`)]
}

function runtimeFailure(detail) {
  const rows = callsOf(detail).filter((row) => (
    row.stage === 'phase6'
    && row.agent_name === 'qa-quality-refactor'
    && pathEndsWith(row.output_path, 'phase6_output_r3.md')
  ))
  const valid = rows.length > 0 && rows.every((row) => (
    row.model_source === 'unknown_runtime'
    && row.receipt_status == null
    && (row.model == null || row.model?.measurable === false)
  ))
  return valid ? [] : [failure('historical-runtime-gap', 'historical Phase 6 unknown runtime was not preserved explicitly')]
}

export function verifyBcin8194DashboardDetail(detail) {
  const totals = detail?.artifact_totals || {}
  const completeness = detail?.completeness || {}
  const failures = [
    ...(totals.undeclared === 0 && totals.missing === 0
      ? [] : [failure('artifact-totals', `undeclared=${totals.undeclared}; missing=${totals.missing}`)]),
    ...(completeness.evaluated === true && completeness.verdict === 'pass'
      && Array.isArray(completeness.violations) && completeness.violations.length === 0
      ? [] : [failure('completeness', `verdict=${completeness.verdict}; violations=${completeness.violations?.length ?? 'unknown'}`)]),
    ...artifactFailures(detail),
    ...figmaFailure(detail),
    ...runtimeFailure(detail),
  ]
  return { ok: failures.length === 0, failures }
}
