import { sanitizeEvidenceText } from '../evidence/sanitize.mjs'
import { labelEffectiveness, withholdCausalSavings } from './evaluate.mjs'
import { SOLE_APPROVER_ROLE } from './schema.mjs'

const KIND_BY_TYPE = Object.freeze({
  detection: 'detection-replay',
  'execution-selection': 'process-rehearsal',
  'signal-handling': 'process-rehearsal',
  'evidence-repair': 'evidence-repair',
})

const PREVENTED_DEFECTS = Object.freeze({
  status: 'withheld',
  reason: 'prevented-defect-totals-not-estimated',
  value: null,
})

function sanitizeTree(value, names) {
  if (typeof value === 'string') return sanitizeEvidenceText(value, names)
  if (Array.isArray(value)) return value.map((item) => sanitizeTree(item, names))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitizeTree(item, names)]),
    )
  }
  return value
}

function approvalBinding(action) {
  const approval = action?.approval ?? {}
  return {
    role: action?.owner ?? approval.approverId ?? SOLE_APPROVER_ROLE,
    approverId: approval.approverId ?? action?.owner ?? null,
    proposalId: action?.proposalId ?? action?.actionId ?? approval.proposalId ?? null,
    proposalVersion: action?.version ?? approval.proposalVersion ?? null,
    proposalDigest: action?.digest ?? approval.proposalDigest ?? null,
    evidenceDigest: action?.evidenceDigest ?? approval.reviewedEvidenceDigest ?? null,
    reviewKind: 'self-review',
  }
}

function verificationFields(action, verification) {
  return {
    kind: verification?.kind ?? KIND_BY_TYPE[action?.actionType] ?? null,
    status: verification?.status ?? 'unverified',
    reason: verification?.reason ?? null,
    preventsDefects: verification?.preventsDefects
      ?? (action?.actionType === 'evidence-repair' ? false : null),
  }
}

function trialFields(action, trial) {
  const activeId = trial?.activeId ?? trial?.active?.actionId ?? null
  const backlogIds = trial?.backlogIds
    ?? (trial?.backlog ?? []).map((row) => row?.actionId ?? row).filter(Boolean)
  const budget = action?.budget ?? trial?.budget ?? trial?.active?.budget ?? null
  return {
    status: action?.trialStatus ?? trial?.status ?? (activeId === action?.actionId ? 'active' : null),
    activeId,
    backlogIds,
    budget,
    checkpoint: budget?.checkpoint ?? trial?.checkpoint ?? null,
  }
}

function adoptionFields(adoption) {
  if (adoption == null) return null
  return {
    metricId: adoption.metricId ?? 'control-adoption',
    status: adoption.status ?? null,
    value: adoption.value ?? null,
    numeratorCount: adoption.numerator?.count ?? null,
    denominatorCount: adoption.denominator?.count ?? null,
    denominatorIds: adoption.denominator?.ids ?? null,
    missingness: adoption.missingness ?? null,
  }
}

function comparisonFields(comparison) {
  if (comparison == null) return { claimKind: 'association' }
  return {
    claimKind: 'association',
    status: comparison.status ?? null,
    reason: comparison.reason ?? null,
    table: comparison.table ?? null,
  }
}

function resolveEffectiveness({ verification, adoption, outcomes }) {
  if (outcomes?.effectiveness != null) return outcomes.effectiveness
  return labelEffectiveness({
    verification,
    adoption,
    recurrence: outcomes?.recurrence,
    comparison: outcomes?.comparison,
  })
}

function dossierFields({ action, verification, trial, adoption, evaluation, outcomes }) {
  const effectiveness = resolveEffectiveness({ verification, adoption, outcomes })
  return {
    actionId: action?.actionId ?? null,
    actionType: action?.actionType ?? null,
    state: action?.state ?? null,
    implementation: action?.implementation ?? null,
    links: action?.links ?? { caseKeys: [], findingIds: [] },
    approval: approvalBinding(action),
    reviewKind: 'self-review',
    independentAudit: action?.independentAudit ?? {
      satisfied: false,
      reason: 'self-review-not-independent-audit',
    },
    verification: verificationFields(action, verification),
    trial: trialFields(action, trial),
    history: action?.history ?? [],
    currentClaim: action?.currentClaim ?? null,
    hypothesis: action?.hypothesis ?? null,
    adoption: adoptionFields(adoption),
    evaluation: evaluation ?? null,
    recurrence: outcomes?.recurrence ?? null,
    comparison: comparisonFields(outcomes?.comparison),
    causalSavings: withholdCausalSavings(),
    preventedDefects: { ...PREVENTED_DEFECTS },
    effectiveness,
    implemented: action?.state === 'implemented' || action?.implemented === true,
    applied: (adoption?.numerator?.count ?? 0) > 0 || action?.applied === true,
    blocked: action?.state === 'blocked' || verification?.status === 'blocked',
    inconclusive: effectiveness.label === 'inconclusive' || verification?.status === 'inconclusive',
    completionIsNotEffectiveness: effectiveness.reason === 'completion-is-not-effectiveness',
    outcomes: outcomes ?? null,
  }
}

export function buildPreventionDossier(input = {}) {
  return sanitizeTree(dossierFields(input), input.names ?? [])
}
