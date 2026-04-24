export const PHASE_IDS = Object.freeze([
  'phase3',
  'phase4a',
  'phase4b',
  'phase5a',
  'phase5b',
  'phase6',
  'phase7',
])

export const BASELINE_TICKETS = Object.freeze([
  Object.freeze({
    featureId: 'BCFR-3801',
    suite: 'non_user_facing',
    tags: Object.freeze(['canonical', 'non_user_facing']),
  }),
  Object.freeze({
    featureId: 'BCIN-976',
    suite: 'user_facing',
    tags: Object.freeze(['canonical', 'user_facing']),
  }),
])

export function buildCaseId(featureId, phaseId) {
  return `${featureId}-${phaseId}`
}

export function buildFixtureDir(featureId, phaseId) {
  return `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/${featureId}/phases/${phaseId}/input`
}

export function buildExpectedDir(featureId, phaseId) {
  return `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/${featureId}/phases/${phaseId}/expected`
}

export function buildGoldenPath(featureId) {
  return `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/${featureId}.md`
}

export function buildPhaseCases() {
  return BASELINE_TICKETS.flatMap(({ featureId, suite, tags }) =>
    PHASE_IDS.map((phaseId) => ({
      id: buildCaseId(featureId, phaseId),
      featureId,
      phaseId,
      suite,
      fixture: buildFixtureDir(featureId, phaseId),
      expectedDir: buildExpectedDir(featureId, phaseId),
      golden: buildGoldenPath(featureId),
      expected_verdict: 'pass',
      tags: Object.freeze([...tags, phaseId]),
    })),
  )
}
