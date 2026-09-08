export function familyKey(proposal) {
  return typeof proposal?.familyId === 'string' ? proposal.familyId : proposal.key
}

const toSet = (values) => new Set(values ?? [])

const intersection = (left, right) => [...left].filter((id) => right.has(id))

function assertNoLeakage(alignment, calibration, audit) {
  const leaked = [
    ...intersection(alignment, calibration),
    ...intersection(alignment, audit),
    ...intersection(calibration, audit),
  ]
  if (leaked.length > 0) throw new Error(`cohort family leakage: ${leaked[0]}`)
}

function assertCdaNotAudit(audit, cda) {
  const overlap = intersection(audit, cda)
  if (overlap.length > 0) {
    throw new Error(`purposive CDA families cannot be auditFamilies: ${overlap[0]}`)
  }
}

const inFamilies = (proposals, families) =>
  (proposals ?? []).filter((proposal) => families.has(familyKey(proposal)))

export function partitionCohorts({
  proposals = [],
  alignmentFamilies = [],
  calibrationFamilies = [],
  auditFamilies = [],
  cdaBatchFamilies = [],
}) {
  const alignment = toSet(alignmentFamilies)
  const calibration = toSet(calibrationFamilies)
  const audit = toSet(auditFamilies)
  const cda = toSet(cdaBatchFamilies)
  assertNoLeakage(alignment, calibration, audit)
  assertCdaNotAudit(audit, cda)
  return {
    alignment: inFamilies(proposals, alignment),
    calibration: inFamilies(proposals, calibration),
    audit: inFamilies(proposals, audit),
    cdaBatch: inFamilies(proposals, cda),
  }
}
