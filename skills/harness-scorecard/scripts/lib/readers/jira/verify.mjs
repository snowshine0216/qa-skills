// Verify-label mapping, label date and eligibility (catalog §3 Skill calls; owner decision 1). Pure.
import { reopenedWithin } from './changelog.mjs'

const PASS_LABELS = ['ai-verify-pass', 'ai-fix-confirmation']
const BLOCK_LABEL = 'ai-verify-block'
const VERIFY_WINDOW_DAYS = 30

const latest = (dates) => dates.filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null

// 'pass' (ai-verify-pass or legacy ai-fix-confirmation) | 'block' | null. When both kinds are
// present, the label added last wins; without history, block wins (the conservative reading).
export const verifyLabel = (labels, labelDates = {}) => {
  const passLabels = PASS_LABELS.filter((l) => labels.includes(l))
  const block = labels.includes(BLOCK_LABEL)
  if (!passLabels.length) return block ? { label: 'block', labelName: BLOCK_LABEL } : { label: null, labelName: null }
  const passName = passLabels.find((l) => labelDates[l]) ?? passLabels[0]
  if (!block) return { label: 'pass', labelName: passName }
  const passAt = latest(passLabels.map((l) => labelDates[l]))
  const blockAt = labelDates[BLOCK_LABEL]
  return passAt && blockAt && Date.parse(passAt) > Date.parse(blockAt)
    ? { label: 'pass', labelName: passName }
    : { label: 'block', labelName: BLOCK_LABEL }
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
