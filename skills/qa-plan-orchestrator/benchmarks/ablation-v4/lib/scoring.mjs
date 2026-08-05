const rows = (value) => Array.isArray(value) ? value : []
const clamp = (value) => Math.max(0, Math.min(1, Number(value) || 0))
const round = (value) => Math.round(value * 1_000_000) / 1_000_000

function ratio(numerator, denominator) {
  return denominator === 0 ? 1 : numerator / denominator
}

function hardGateFailures(golden, observed) {
  const covered = new Set(rows(observed.covered_obligation_ids))
  const traced = new Set(rows(observed.traced_source_families))
  const missingFamilies = rows(observed.required_source_families).filter((family) => !traced.has(family))
  const missingRequired = rows(golden.obligations)
    .filter((obligation) => ['P0', 'P1'].includes(obligation.priority) && !covered.has(obligation.obligation_id))
  return [
    ...missingFamilies.map((family) => `missing required source family ${family}`),
    ...missingRequired.map((obligation) => `missed required obligation ${obligation.obligation_id}`),
  ]
}

export function scoreArm({ golden, observed = {}, weights }) {
  if (golden?.status !== 'approved') {
    return {
      score_status: 'unscored',
      reason: 'BCIN-8194 obligations remain candidate until human leaf adjudication',
      total: null,
      hard_gate_passed: null,
      hard_gate_failures: [],
    }
  }
  const obligations = rows(golden.obligations)
  const covered = new Set(rows(observed.covered_obligation_ids))
  const requiredFamilies = rows(observed.required_source_families)
  const traced = new Set(rows(observed.traced_source_families))
  const components = {
    obligation_recall: ratio(obligations.filter((row) => covered.has(row.obligation_id)).length, obligations.length),
    evidence_faithfulness: ratio(requiredFamilies.filter((family) => traced.has(family)).length, requiredFamilies.length),
    deterministic_quality: clamp(observed.deterministic_quality),
    efficiency: clamp(observed.efficiency),
  }
  const total = Object.entries(weights).reduce((sum, [key, weight]) => sum + components[key] * weight, 0)
  const failures = hardGateFailures(golden, observed)
  return {
    score_status: 'scored',
    components: Object.fromEntries(Object.entries(components).map(([key, value]) => [key, round(value)])),
    total: round(total),
    hard_gate_passed: failures.length === 0,
    hard_gate_failures: failures,
  }
}

export function buildObservedCoverage({ golden, coverage, requiredSourceFamilies, deterministicQuality, efficiency }) {
  const mappings = rows(coverage?.obligations)
  const byId = new Map(mappings.map((row) => [row.obligation_id, row]))
  const missing = rows(golden?.obligations).map((row) => row.obligation_id).filter((id) => !byId.has(id))
  if (missing.length > 0) throw new Error(`missing explicit adjudication for obligations: ${missing.join(', ')}`)
  const covered = mappings.filter((row) => row.covered === true && rows(row.source_references).length > 0).map((row) => row.obligation_id)
  return {
    covered_obligation_ids: covered,
    traced_source_families: rows(coverage?.traced_source_families),
    required_source_families: rows(requiredSourceFamilies),
    deterministic_quality: deterministicQuality,
    efficiency,
  }
}

export function buildExperimentComparison(scores) {
  const arms = rows(scores).map((score) => ({ ...score }))
  const allScored = arms.length > 0 && arms.every((score) => score.score_status === 'scored')
  const goldenDigests = new Set(arms.map((score) => score.golden_sha256).filter(Boolean))
  const sameGolden = allScored && goldenDigests.size === 1 && arms.every((score) => score.golden_sha256)
  const ranked = sameGolden ? arms.filter((score) => score.hard_gate_passed === true).sort((left, right) => right.total - left.total) : []
  const control = arms.find((score) => score.arm_id === 'control')
  return {
    score_status: allScored ? (sameGolden ? 'scored' : 'invalid') : 'unscored',
    winner_arm_id: sameGolden ? ranked[0]?.arm_id ?? null : null,
    golden_sha256: sameGolden ? [...goldenDigests][0] : null,
    arms: arms.map((score) => ({
      ...score,
      delta_from_control: allScored && control ? round(score.total - control.total) : null,
    })),
  }
}
