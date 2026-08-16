import { PROJECT_KEYS, PRESERVED_FIELDS } from './constants.mjs'

const HEX64 = /^[a-f0-9]{64}$/
const instant = (value) => Date.parse(value)
const sameValues = (left, right) => JSON.stringify(left) === JSON.stringify(right)

const scalarMatches = (actual, expected) => Object.entries(expected)
  .filter(([key]) => key !== 'hashes')
  .every(([key, value]) => actual[key] === value)

const hashMatches = (actual, names = []) => names.every((name) => HEX64.test(actual[name] ?? ''))

const approvalMatches = (actual, expected) => Boolean(actual && expected)
  && scalarMatches(actual, expected)
  && hashMatches(actual, expected.hashes)
  && (actual.decision == null || actual.decision === 'approved')

const windowsOrdered = (shadow, canary) => instant(shadow.startAt) < instant(shadow.endAt)
  && instant(shadow.endAt) <= instant(canary.startAt)
  && instant(canary.startAt) < instant(canary.endAt)

const canaryNarrower = (shadow, canary) => Array.isArray(canary.cohortIds) && Array.isArray(shadow.cohortIds)
  && canary.cohortIds.every((id) => shadow.cohortIds.includes(id))
  && canary.cohortIds.length < shadow.cohortIds.length
  && Array.isArray(canary.issueKeys) && canary.issueKeys.every((key) => shadow.issueKeys.includes(key))

const sameCohort = (shadow, canary) => sameValues(shadow.projectKeys ?? PROJECT_KEYS, canary.projectKeys ?? PROJECT_KEYS)
  && shadow.provider === canary.provider && shadow.model === canary.model
  && shadow.sourcePolicyVersion === canary.sourcePolicyVersion
  && shadow.rosterPolicyVersion === canary.rosterPolicyVersion
  && shadow.operatorPolicyVersion === canary.operatorPolicyVersion

const preserved = (rollback) => Boolean(rollback && PRESERVED_FIELDS.every((name) => rollback[name] === true))

const closed = (cutover) => {
  const closure = cutover?.cutoverBlockerClosure
  return Boolean(closure) && Object.values(closure).every((count) => count === 0)
}

export const materializeCase = (fixture, namedCase, approvals) => {
  const override = namedCase.override ?? {}
  const baseline = fixture.baseline
  const canaryOverride = override.canary ?? {}
  const shared = {
    sourcePolicyVersion: baseline.sourcePolicyVersion,
    rosterPolicyVersion: baseline.rosterPolicyVersion,
    operatorPolicyVersion: baseline.operatorPolicyVersion,
    projectKeys: baseline.projectKeys,
  }
  return {
    sourceKind: fixture.sourceKind,
    commit: baseline.commit,
    tree: baseline.tree,
    versionBundleSha256: baseline.versionBundleSha256,
    expectedApprovals: fixture.expectedApprovals,
    approvals: { ...approvals, ...(override.approvals ?? {}) },
    shadow: {
      ...baseline.shadow, ...(override.shadow ?? {}), ...shared,
      provider: baseline.provider, model: baseline.model,
    },
    canary: {
      ...baseline.canary, ...canaryOverride, ...shared,
      provider: canaryOverride.provider ?? baseline.provider,
      model: canaryOverride.model ?? baseline.model,
    },
    rollback: override.rollback === null ? null : { ...baseline.rollback, ...(override.rollback ?? {}) },
    cutover: { ...baseline.cutover, ...(override.cutover ?? {}) },
  }
}

export const deriveRolloutState = (input) => {
  const findings = []
  let approvalInputMismatchCount = 0
  let crossCohortInheritanceCount = 0
  let unsafeCutoverCount = 0
  if (![input.approvals?.support, input.approvals?.roster, input.approvals?.operator]
    .every((actual, index) => approvalMatches(actual, [
      input.expectedApprovals?.support, input.expectedApprovals?.roster, input.expectedApprovals?.operator,
    ][index]))) {
    approvalInputMismatchCount += 1
    findings.push('approval-input-mismatch')
  }
  if (!sameCohort(input.shadow, input.canary)) {
    crossCohortInheritanceCount += 1
    findings.push('cross-cohort-inheritance')
  }
  if (!canaryNarrower(input.shadow, input.canary)) {
    crossCohortInheritanceCount += 1
    findings.push('widened-canary')
  }
  if (!windowsOrdered(input.shadow, input.canary)) {
    unsafeCutoverCount += 1
    findings.push('overlapping-or-reversed-windows')
  }
  if (!input.rollback) {
    unsafeCutoverCount += 1
    findings.push('missing-rollback')
  }
  if (!closed(input.cutover)) {
    unsafeCutoverCount += 1
    findings.push('unsafe-cutover')
  }
  const residual = approvalInputMismatchCount + crossCohortInheritanceCount + unsafeCutoverCount
  return {
    sourceKind: input.sourceKind,
    status: residual === 0 ? 'green' : 'red',
    approvalInputMismatchCount,
    crossCohortInheritanceCount,
    unsafeCutoverCount,
    rollbackPreservesState: preserved(input.rollback),
    rollback: input.rollback ?? {},
    findings,
  }
}

export const assertNarrowCanary = (shadow, canary) => {
  if (!canaryNarrower(shadow, canary) || !sameCohort(shadow, canary)) {
    throw new Error('canary cohort must be a strict narrowing of the approved shadow cohort')
  }
}

export const assertOrderedWindows = (shadow, canary) => {
  if (!windowsOrdered(shadow, canary)) {
    throw new Error('shadow and canary windows must be non-overlapping and ordered')
  }
}
