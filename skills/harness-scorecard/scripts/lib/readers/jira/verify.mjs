// Verify-label mapping, label date and eligibility (catalog §3 Skill calls; owner decision 1). Pure.
import { reopenedWithin } from './changelog.mjs'
import { VERIFY_KINDS } from './verifyLabels.mjs'

const VERIFY_WINDOW_DAYS = 30
const NO_LABEL = Object.freeze({ label: null, labelName: null })

const latest = (dates) => dates.filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null

const presentKinds = (labels, labelDates) => VERIFY_KINDS.flatMap(({ label, names }) => {
  const present = names.filter((name) => labels.includes(name))
  if (!present.length) return []
  const labelName = present.find((name) => labelDates[name]) ?? present[0]
  return [{ label, labelName, at: latest(present.map((name) => labelDates[name])) }]
})

// 'not-testable' | 'pass' | 'block' | 'fail' | null. With several kinds, the label added last wins; if any of
// them has no changelog date, the first kind wins (not-testable, then fail over block over pass).
export const verifyLabel = (labels, labelDates = {}) => {
  const kinds = presentKinds(labels, labelDates)
  if (!kinds.length) return NO_LABEL
  const allDated = kinds.every((k) => k.at)
  const winner = allDated ? [...kinds].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] : kinds[0]
  return { label: winner.label, labelName: winner.labelName }
}

// Label date: when the changelog shows the label added, else resolutiondate.
export const labelDate = (labelName, stored, history) => {
  const fromHistory = labelName && history ? history.labelDates?.[labelName] ?? null : null
  if (fromHistory) return { labelAt: fromHistory, labelDateBasis: 'changelog' }
  if (labelName && stored.resolutiondate) return { labelAt: stored.resolutiondate, labelDateBasis: 'resolutiondate' }
  return { labelAt: null, labelDateBasis: null }
}

export const reopenedAfterLabel = (labelAt, history) =>
  labelAt && history ? reopenedWithin(history.events, labelAt, VERIFY_WINDOW_DAYS) : null

// Eligible = resolved Done AND you are QA Owner on the defect or on a feature it links to.
export const isEligible = (stored, featureKeys, ownership) => {
  if (!ownership.available) return null
  return stored.resolution === 'Done' && (ownership.ownedKeys.has(stored.key) || featureKeys.length > 0)
}
