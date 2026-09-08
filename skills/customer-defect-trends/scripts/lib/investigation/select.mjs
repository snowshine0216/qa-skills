export const MAX_NEW_FAMILIES = 5

const RANK_KEYS = ['impact', 'recurrence', 'contradiction', 'actionability']
const REJECT_REASON = 'beyond-family-cap'

const numeric = (value) => (Number.isFinite(value) ? value : 0)

const compareRank = (left, right) => {
  for (const key of RANK_KEYS) {
    const delta = numeric(right[key]) - numeric(left[key])
    if (delta !== 0) return delta
  }
  return String(left.familyId ?? '').localeCompare(String(right.familyId ?? ''))
}

const familyCap = (policy) => {
  const requested = policy?.maxFamilies
  if (!Number.isFinite(requested)) return MAX_NEW_FAMILIES
  return Math.min(Math.max(0, requested), MAX_NEW_FAMILIES)
}

const isChallenging = (family) => family.hypothesisAlignment === 'challenges-leading'
const isPoor = (family) => family.evidenceRichness === 'poor'
const isConvenient = (family) => (
  family.hypothesisAlignment === 'supports-leading' && family.evidenceRichness !== 'poor'
)

const copyFamily = (family) => ({
  ...family,
  complaints: [...(family.complaints ?? [])],
})

const rankedFamilies = (families) => [...(families ?? [])].sort(compareRank)

const missingRequired = (ranked, selected) => {
  const picks = []
  if (!selected.some(isChallenging)) {
    const candidate = ranked.find((family) => isChallenging(family) && !selected.includes(family))
    if (candidate) picks.push(candidate)
  }
  const considered = [...selected, ...picks]
  if (!considered.some(isPoor)) {
    const candidate = ranked.find((family) => isPoor(family) && !considered.includes(family))
    if (candidate) picks.push(candidate)
  }
  return picks
}

const dropConvenient = (selected, count) => {
  if (count <= 0) return selected
  const convenient = selected.filter(isConvenient)
  const drop = new Set(convenient.slice(Math.max(0, convenient.length - count)))
  return selected.filter((family) => !drop.has(family))
}

const applyDiversity = (ranked, baseline, cap) => {
  const picks = missingRequired(ranked, baseline)
  const overflow = baseline.length + picks.length - cap
  const kept = dropConvenient(baseline, overflow)
  const room = Math.max(0, cap - kept.length)
  const added = picks.filter((family) => !kept.includes(family)).slice(0, room)
  return [...kept, ...added].sort(compareRank)
}

export function selectInvestigationBatch({ families, policy } = {}) {
  const ranked = rankedFamilies(families)
  const cap = familyCap(policy)
  const selected = applyDiversity(ranked, ranked.slice(0, cap), cap)
  const selectedIds = new Set(selected.map((family) => family.familyId))
  return {
    familyIds: selected.map((family) => family.familyId),
    selected: selected.map(copyFamily),
    rejected: ranked
      .filter((family) => !selectedIds.has(family.familyId))
      .map((family) => ({ familyId: family.familyId, reason: REJECT_REASON })),
    denominator: 'purposive-investigation',
  }
}
