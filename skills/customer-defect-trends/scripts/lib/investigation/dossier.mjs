import { sanitizeEvidenceText } from '../evidence/sanitize.mjs'

const reuseActionOf = (claim) => (
  claim?.reuseAction
  ?? claim?.cdaReuse?.action
  ?? (claim?.proofStatus === 'reused' ? 'reuse' : 'new')
)

const emptyCounterexamples = () => ({
  factorPresentNoEscape: [],
  factorAbsentEscape: [],
})

function dossierFields({
  finding,
  claim,
  batch,
  hypothesis,
  evidence,
  familyId,
  costs,
  nextAction,
}) {
  const table = finding?.table ?? {}
  return {
    familyId: familyId ?? null,
    claimKind: claim?.claimKind ?? finding?.claimKind ?? 'association',
    proofStatus: claim?.proofStatus ?? 'absent',
    role: claim?.role ?? null,
    reuseAction: reuseActionOf(claim),
    replay: false,
    nEligible: finding?.nEligible ?? 0,
    effectSizes: {
      riskDifference: table.riskDifference ?? null,
      riskRatio: table.riskRatio ?? null,
    },
    uncertainty: finding?.uncertainty ?? null,
    counterexamples: finding?.counterexamples ?? emptyCounterexamples(),
    hypothesis: hypothesis ?? null,
    evidence: evidence ?? null,
    costs: costs ?? batch?.costs ?? null,
    nextAction: nextAction ?? null,
    batch: batch ?? null,
  }
}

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

export function buildDriverDossier(input = {}) {
  return sanitizeTree(dossierFields(input), input.names ?? [])
}
