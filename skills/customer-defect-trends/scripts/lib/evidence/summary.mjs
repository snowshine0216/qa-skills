const asStatus = (value) => (typeof value === 'string' && value.length > 0 ? value : null)

const listCount = (value) => (Array.isArray(value) ? value.length : 0)

const subtypeOf = (assessment) => (
  assessment?.proposed?.rca?.testingGapSubtype
  ?? assessment?.testingGapSubtype
  ?? null
)

const scoreOf = (assessment) => (
  assessment?.proposed?.rca?.confidence?.provisionalScore
  ?? assessment?.provisionalScore
  ?? null
)

const statusOf = (lookup, assessment) => {
  const raw = lookup?.evidenceStatus
    ?? (assessment?.outcome === 'insufficient_evidence' ? 'unknown' : null)
    ?? (lookup || assessment ? 'unknown' : null)
  if (raw === 'no-test') return 'unknown'
  return asStatus(raw)
}

export function evidenceSummary(lookup, assessment) {
  if (!lookup && !assessment) return null
  return {
    status: statusOf(lookup, assessment) ?? 'unknown',
    plannedStatus: asStatus(lookup?.planned?.status),
    executedStatus: asStatus(lookup?.executed?.status),
    testingGapSubtype: subtypeOf(assessment) ?? lookup?.testingGapSubtype ?? null,
    provisionalScore: scoreOf(assessment) ?? lookup?.provisionalScore ?? null,
    plannedCount: listCount(lookup?.planned?.scenarios),
    executedCount: listCount(lookup?.executed?.attempts),
    failedGate: lookup?.failedGate ?? assessment?.failedGate ?? null,
    sourceVersion: lookup?.sourceVersion ?? lookup?.planned?.version ?? null,
    testedIdentity: lookup?.testedIdentity ?? lookup?.executed?.artifactId ?? null,
    deliveredIdentity: lookup?.deliveredIdentity ?? lookup?.delivered?.artifactId ?? null,
    nextAction: lookup?.nextAction ?? assessment?.nextAction ?? null,
  }
}

export function redactBlindProposal(item) {
  if (item?.blind !== true) return item
  return {
    ...item,
    rcaClass: null,
    rcaGist: null,
    draft: item.draft ? { ...item.draft, rcaClass: null, rcaGist: null } : item.draft,
    evidence: item.evidence ? { ...item.evidence, provisionalScore: null } : item.evidence,
  }
}
