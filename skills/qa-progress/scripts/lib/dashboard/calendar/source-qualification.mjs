import { qualifyCoverageClaim } from './coverage-proof.mjs'

const SCHEMA = 'qa-progress-calendar-source-qualification/v1'
const COVERAGE_SCHEMA = 'qa-progress-calendar-coverage/v1'
const METRIC = { metricId: 'rtt-outcomes', stream: 'rtt',
  populationKey: 'rtt-authoritative-verification-events' }

const diagnostic = code => ({ code })

export function sourceQualification(source) {
  const coverage = source?.coverage
  const base = { schema: SCHEMA, metricId: METRIC.metricId }
  if (coverage == null || typeof coverage !== 'object' || Array.isArray(coverage) ||
    coverage.schema !== COVERAGE_SCHEMA) {
    return { ...base, diagnostics: [diagnostic('COVERAGE_CONTAINER_INVALID')], claims: [] }
  }
  if (!Array.isArray(coverage.claims)) {
    return { ...base, diagnostics: [diagnostic('COVERAGE_CLAIMS_INVALID')], claims: [] }
  }
  const claims = coverage.claims.map((claim, claimIndex) => ({ claimIndex,
    ...qualifyCoverageClaim(claim, { ...METRIC, sourceId: source?.id }) }))
  return { ...base, diagnostics: [], claims }
}

export const sourceQualificationSchema = SCHEMA
