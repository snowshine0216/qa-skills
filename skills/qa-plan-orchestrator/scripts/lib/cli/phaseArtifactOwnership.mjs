const PHASE = 'phase(?:0(?:_5)?|1|2(?:_5)?|3|4(?:a|b|c|_5)|5[ab]|6|7)'
const PHASE_IDS = new Set([
  'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3',
  'phase4a', 'phase4b', 'phase4c', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7',
])

const result = (owner, role, reason, direction = 'out') => ({
  owner,
  role,
  direction,
  source: 'producer_contract',
  reason,
})

const exactRules = new Map([
  ['context/collapse_evidence_advisories.md', result('phase5a', 'supporting', 'phase5a collapse evidence advisory')],
  ['context/phase5a_round_feedback.md', result('phase5a', 'diagnostic', 'phase5a round feedback')],
  ['halt_phase5a.md', result('phase5a', 'diagnostic', 'phase5a halt record')],
  ['halt_phase7.md', result('phase7', 'diagnostic', 'phase7 halt record')],
  ['improvement_suggestions.md', result('phase7', 'material', 'phase7 improvement suggestions')],
  ['objects_classifier_output.md', result('phase7', 'material', 'phase7 classifier narrative')],
  ['objects_to_create.json', result('phase7', 'material', 'phase7 object creation manifest')],
  ['phase4a_subcategory_breakdown.json', result('phase4a', 'supporting', 'phase4a subcategory breakdown')],
  ['qa_execution_contract.json', result('phase7', 'material', 'phase7 execution contract')],
  ['qa_plan_final.xmind', result('phase7', 'material', 'phase7 final XMind export')],
  ['qa_plan_final.xmindmark', result('phase7', 'material', 'phase7 final XMindMark source')],
  ['refine_evidence_manifest.json', result('phase7', 'supporting', 'phase7 refinement evidence manifest')],
  ['suggestion_manifest.json', result('phase7', 'supporting', 'phase7 suggestion manifest')],
])

const runSystemPaths = new Set([
  'cost_events.jsonl',
  'cost_report.json',
  'cost_report.md',
  'run_report.json',
  'trace.jsonl',
])

const pathRules = [
  [/^\.staging\/objects-to-create\//, 'phase7', 'diagnostic', 'phase7 classifier staging receipt'],
  [/^\.staging\/wiki\//, 'phase7', 'diagnostic', 'phase7 wiki compile staging'],
  [/^context\/wiki_article_[^/]+\.md$/, 'phase7', 'material', 'phase7 wiki article snapshot'],
  [/^context\/figma_frames\//, 'phase0', 'material', 'phase0 supplied Figma frame evidence', 'in'],
  [/^context\/figma_frames_manifest_.*\.json$/, 'phase0', 'supporting', 'phase0 supplied Figma frame manifest'],
  [/^context\/recovery\/pre-capability-adoption-spine\//, 'phase2_5', 'diagnostic', 'phase2_5 pre-capability adoption spine'],
  [/^context\/recovery\/stale-capability-reference-[^/]+\//, 'phase2_5', 'supporting', 'phase2_5 stale capability reference'],
  [/^context\/sibling_plans_[^/]+\/_fetch\.json$/, 'phase0', 'supporting', 'phase0 sibling evidence retrieval record'],
  [/^context\/developer_smoke_test_[^/]+\.md$/, 'phase7', 'supporting', 'phase7 developer smoke test'],
  [/^context\/final_plan_summary_[^/]+\.md$/, 'phase7', 'supporting', 'phase7 final plan summary'],
  [/^context\/finalization_record_[^/]+\.md$/, 'phase7', 'supporting', 'phase7 finalization record'],
  [/^context\/gesture_lint_[^/]+\.md$/, 'phase5a', 'diagnostic', 'phase5a gesture lint'],
  [/^context\/validator_feedback_phase5a_[^/]+\.md$/, 'phase5a', 'diagnostic', 'phase5a validator feedback'],
  [/^coverage_preservation_audit_phase5a_r\d+\.json(?:\.rejected-.+)?$/, 'phase5a', 'diagnostic', 'phase5a coverage preservation audit'],
  [/^coverage_preservation_audit_phase6_r\d+\.json$/, 'phase6', 'diagnostic', 'phase6 coverage preservation audit'],
  [/^seeds\/phase5a_review_r\d+\.(?:md|json|state\.json)(?:\.rejected-.+)?$/, 'phase5a', 'supporting', 'phase5a review seed'],
  [/^(?:context\/)?(?:review_delta|review_notes)_[^/]+_phase5a_r\d+\.md(?:\.rejected-.+)?$/, 'phase5a', 'material', 'phase5a review artifact'],
  [/^(?:drafts\/)?qa_plan_phase5a_r\d+\.md(?:\.rejected-.+)?$/, 'phase5a', 'material', 'phase5a draft artifact'],
  [/^phase5a_(?:review|refactor)_output_r\d+\.md(?:\.rejected-.+)?$/, 'phase5a', 'material', 'phase5a review loop output'],
  [/^phase1_[^/]+_output\.md\.dispatch-receipt\.json$/, 'phase1', 'diagnostic', 'phase1 parent dispatch receipt'],
  [/^qa_plan_final_\d{8}_\d{6}Z\.(?:md|xmind|xmindmark)$/, 'phase7', 'material', 'phase7 timestamped final archive'],
]

const normalizeRelativePath = (relPath) => {
  if (typeof relPath !== 'string' || relPath.length === 0) return null
  const normalized = relPath.replaceAll('\\', '/')
  if (normalized.startsWith('/') || normalized.split('/').includes('..')) return null
  return normalized
}

const classifyRiskTraceability = (relPath, metadata) => {
  if (!/^context\/risk_traceability_[^/]+\.json$/.test(relPath)) return null
  const owner = typeof metadata?.phase === 'string' && PHASE_IDS.has(metadata.phase)
    ? metadata.phase
    : null
  return owner
    ? result(owner, 'material', `risk traceability artifact persisted phase=${owner}`)
    : null
}

const classifyPhaseDiagnostic = (relPath) => {
  const match = relPath.match(new RegExp(`^(?:logs\/(${PHASE})-r\\d+\\.log|eval\/(${PHASE})_post_validation\\.json)$`))
  const owner = match?.[1] ?? match?.[2]
  return owner ? result(owner, 'diagnostic', `${owner} validation or execution log`) : null
}

const classifyByRule = (relPath) => {
  const match = pathRules.find(([pattern]) => pattern.test(relPath))
  return match ? result(match[1], match[2], match[3], match[4]) : null
}

const explicitAttempt = (relPath, classification) => {
  if (!classification?.owner) return classification
  const logRound = relPath.match(/^logs\/[^/]+-r(\d+)\.log$/)?.[1]
  const phase5aRound = classification.owner === 'phase5a'
    ? relPath.match(/(?:^|_)r(\d+)(?:\.|_|$)/)?.[1]
    : null
  const attempt = Number(logRound ?? phase5aRound)
  return Number.isInteger(attempt) && attempt > 0 ? { ...classification, attempt } : classification
}

export const classifyQpoArtifact = ({ relPath, metadata = null } = {}) => {
  const normalized = normalizeRelativePath(relPath)
  if (!normalized) return null
  if (runSystemPaths.has(normalized)) return result(null, 'run_system', 'run-system metadata', null)
  const exact = exactRules.get(normalized)
  const classification = (exact ? { ...exact } : null)
    ?? classifyRiskTraceability(normalized, metadata)
    ?? classifyPhaseDiagnostic(normalized)
    ?? classifyByRule(normalized)
    ?? null
  return explicitAttempt(normalized, classification)
}
