import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { coverageForDay } from '../calendar/coverage.mjs'
import { coverageClaimInterval, qualifyCoverageClaim, validProofReference } from '../calendar/coverage-proof.mjs'
import { RCA_STAGES } from './stage-join.mjs'
const population = 'rca-stage-events/v1'
const key = stage => `${population}:${stage}`
const isObject = claim => claim != null && typeof claim === 'object' && !Array.isArray(claim)
const bound = (source, ref) => validProofReference(ref) &&
  (source.envelope.inputs ?? []).some(input => canonicalJson(input) === canonicalJson(ref))
const relevantStage = (claim, stage) => !RCA_STAGES.includes(claim?.stage) || claim.stage === stage
function normalizeClaim(source, claim, stage) {
  const original = isObject(claim) ? claim : {}
  const recognized = original.stage === stage && original.population === population
  const different = typeof original.population === 'string' && original.population.trim().length > 0 && original.population !== population
  const proofBound = Array.isArray(original.proofRefs) && original.proofRefs.every(ref => bound(source, ref))
  return { ...original, stream: 'rca', populationKey: recognized ? key(stage) : different ? `unrecognized-population:${original.population}` : null,
    proofRefs: proofBound ? original.proofRefs : [] }
}
function normalizedSource(source, stage) {
  const claims = source.envelope.rcaStageEvidence.coverage
  return { id: source.id, coverage: { schema: 'qa-progress-calendar-coverage/v1',
    claims: Array.isArray(claims) ? claims.filter(claim => relevantStage(claim, stage))
      .map(claim => normalizeClaim(source, claim, stage)) : null } }
}
function diagnosticsFor(source, stage, interval) {
  const claims = source.envelope.rcaStageEvidence.coverage
  if (!Array.isArray(claims)) return [{ sourceId: source.id, original: claims ?? null,
    qualification: { state: 'qualified', reason: 'COVERAGE_CLAIMS_INVALID' } }]
  return claims.filter(claim => relevantStage(claim, stage)).flatMap(claim => {
    const normalized = normalizeClaim(source, claim, stage), span = coverageClaimInterval(normalized)
    if (span && (span.end <= interval.start || span.start >= interval.end)) return []
    return [{ sourceId: source.id, original: claim, qualification: qualifyCoverageClaim(normalized,
      { stream: 'rca', populationKey: key(stage), sourceId: source.id }) }]
  })
}
// Only selected internal native-stage sources enter this adapter; generic coverage is never authority.
export function stageCoverageForDay(sources, stage, day) {
  const interval = { start: Date.parse(day.start), end: Date.parse(day.end) }
  const coverage = coverageForDay(sources.map(source => normalizedSource(source, stage)), interval,
    { stream: 'rca', populationKey: key(stage) })
  const diagnostics = sources.flatMap(source => diagnosticsFor(source, stage, interval))
    .sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
  return { ...coverage, diagnostics,
    action: 'Inspect the original stage population proof, window, observation, knowledge cutoff and explicit gaps; retain authoritative complete coverage for this Shanghai day.' }
}
