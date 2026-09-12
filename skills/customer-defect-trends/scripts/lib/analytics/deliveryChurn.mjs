import {
  measureChangeSpread,
  measureDeliveredChurn,
  measureDevelopmentChurn,
  measureRepeatedModification,
} from '../delivery/churn.mjs'
import { resolveArtifactApplicability } from '../delivery/artifact.mjs'
import { classifyChangeRole } from '../delivery/roles.mjs'
import { buildMetricRecord, withholdMetric } from './metric.mjs'

const idsOf = (value) => Array.isArray(value?.memberIds) ? [...value.memberIds].sort() : []
const filesOf = (value) => Array.isArray(value?.files) ? value.files : []
const member = (ids) => ({ ids, count: ids.length })
const metricContext = (input, metricId, unit) => ({
  metricId,
  unit,
  snapshotId: input.snapshotId,
  cohortId: input.cohortId ?? null,
  bundleRevision: input.bundleRevision ?? null,
  sourceDigests: { ...(input.sourceDigests ?? {}) },
  populationPolicy: 'release-pinned-delivery-evidence',
  measurementKind: metricId === 'delivered-code-churn' ? 'eligible-delivered-delta' : null,
  acquisitionReason: input.deliveryChurn?.acquisitionReason ?? null,
})

const withheld = (input, metricId, unit, reason) => withholdMetric({
  ...metricContext(input, metricId, unit),
  reason,
})

const deliveredGate = (evidence) => {
  const role = classifyChangeRole(evidence.roleEvidence)
  if (role.role !== 'candidate') return `role-${role.role}`
  if (evidence.predecessorStatus !== 'available') return 'predecessor-unknown'
  const artifact = resolveArtifactApplicability(evidence.artifactEvidence)
  if (artifact.status === 'unknown') return 'artifact-missing'
  if (!['applicable', 'applicable_equivalent'].includes(artifact.status)) return 'artifact-inapplicable'
  return null
}

const deliveredMetrics = (input) => {
  const evidence = input.deliveryChurn
  if (!evidence?.predecessor || !evidence?.delivered) {
    return [
      withheld(input, 'delivered-code-churn', 'loc', 'missing-delivery-evidence'),
      withheld(input, 'relative-delivered-churn', 'ratio', 'missing-predecessor-loc'),
    ]
  }
  const gate = deliveredGate(evidence)
  if (gate) return [
    withheld(input, 'delivered-code-churn', 'loc', gate),
    withheld(input, 'relative-delivered-churn', 'ratio', gate),
  ]
  const measured = measureDeliveredChurn(evidence)
  const numerator = member(idsOf(evidence.delivered))
  const denominator = member(idsOf(evidence.predecessor))
  const shared = {
    numerator,
    denominator,
    missingness: { ids: [], count: 0, reason: null },
    eligibility: 'eligible',
  }
  const churn = buildMetricRecord({
    ...metricContext(input, 'delivered-code-churn', 'loc'),
    ...shared,
    status: 'computed',
    value: measured.churn,
    reason: null,
  })
  const relative = measured.relative == null
    ? withheld(input, 'relative-delivered-churn', 'ratio', 'zero-predecessor-baseline')
    : buildMetricRecord({
      ...metricContext(input, 'relative-delivered-churn', 'ratio'),
      ...shared,
      status: 'computed',
      value: measured.relative,
      reason: null,
    })
  return [churn, relative]
}

const developmentMetric = (input) => {
  const development = input.deliveryChurn?.development
  if (!development) return withheld(input, 'development-activity-churn', 'loc', 'missing-development-evidence')
  const ids = idsOf(development)
  const measured = measureDevelopmentChurn(development)
  return buildMetricRecord({
    ...metricContext(input, 'development-activity-churn', 'loc'),
    numerator: member(ids), denominator: member(ids), status: 'computed', value: measured.churn,
    reason: null, eligibility: 'eligible',
  })
}

const spreadMetric = (input) => {
  const spread = input.deliveryChurn?.spread
  if (!spread) return withheld(input, 'change-spread', 'typed-counts', 'missing-spread-evidence')
  const ids = idsOf(spread)
  const dimensionIds = (values, key) => (values ?? []).map((value) => (
    typeof value === 'string' ? value : value?.[key] ?? value?.id ?? value?.name ?? null
  )).filter(Boolean).sort()
  return buildMetricRecord({
    ...metricContext(input, 'change-spread', 'typed-counts'),
    numerator: member(ids), denominator: member(ids), status: 'computed',
    value: measureChangeSpread(spread), reason: null, eligibility: 'eligible',
    dimensions: {
      fileIds: dimensionIds(spread.files, 'path'),
      componentIds: dimensionIds(spread.components, 'id'),
      contractIds: dimensionIds(spread.contracts, 'id'),
    },
  })
}

const repeatedIds = (repeated) => filesOf(repeated)
  .filter((file) => !(repeated.policy?.excludeKinds ?? ['generated', 'vendor', 'binary']).includes(file.kind))
  .map((file) => file.path)
  .filter((path) => new Set(repeated.canonicalChangeIdsByFile?.[path] ?? []).size >= (repeated.threshold ?? 2))
  .sort()

const repeatedMetric = (input) => {
  const repeated = input.deliveryChurn?.repeated
  if (!repeated) return withheld(input, 'repeated-modification-share', 'share', 'missing-repetition-evidence')
  const measured = measureRepeatedModification(repeated)
  const denominatorIds = filesOf(repeated)
    .filter((file) => !(repeated.policy?.excludeKinds ?? ['generated', 'vendor', 'binary']).includes(file.kind))
    .map((file) => file.path)
    .sort()
  if (measured.share == null) return withheld(input, 'repeated-modification-share', 'share', 'no-eligible-changed-files')
  return buildMetricRecord({
    ...metricContext(input, 'repeated-modification-share', 'share'),
    numerator: member(repeatedIds(repeated)), denominator: member(denominatorIds),
    status: 'computed', value: measured.share, reason: null, eligibility: 'eligible',
  })
}

export function buildDeliveryChurnMetrics(input = {}) {
  if (!input.deliveryChurn) return []
  return [
    ...deliveredMetrics(input),
    developmentMetric(input),
    spreadMetric(input),
    repeatedMetric(input),
  ]
}
