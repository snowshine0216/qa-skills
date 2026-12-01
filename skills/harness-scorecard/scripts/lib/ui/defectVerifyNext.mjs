// Defect verify: each defect's Next step and the verdict mix (SPEC defect-verify-verdicts V1.2, V1.3). Pure.
// defect: { latestVerdict, jiraSettle: { outcome } | null, env, blockedReason }. A BLOCKED reads "unblock: <reason>"
// when its latest run recorded context.blocked_reason, else "unblock". A FIXED the owner moved back (owner-rejected) or
// that reopened has gone back to development, so it reads like a NOT_FIXED: re-verify on the next fix. A FIXED that
// holds or is in its window, a NOT_TESTABLE (never retried) and anything else need no step: null ("none").
// A NO_ENV (V5) reads "configure the env slot", with ": <slots>" when its latest run recorded context.no_env_slots.
const REVERIFY = 're-verify on next fix'
const BACK_TO_DEV = new Set(['owner-rejected', 'reopened'])

const fixedStep = (outcome) => {
  if (outcome === 'awaiting-owner') return 'owner to close'
  return BACK_TO_DEV.has(outcome) ? REVERIFY : null
}

const NO_ENV_STEP = 'configure the env slot'

export const nextStepOf = ({ latestVerdict, jiraSettle, env = null, blockedReason = null, noEnvSlots = null }) => {
  if (latestVerdict === 'FIXED') return fixedStep(jiraSettle?.outcome ?? null)
  if (latestVerdict === 'NOT_FIXED') return REVERIFY
  if (latestVerdict === 'BLOCKED') return blockedReason ? `unblock: ${blockedReason}` : 'unblock'
  if (latestVerdict === 'SKIPPED') return `re-check when ${env ?? 'the env'} upgrades`
  if (latestVerdict === 'NO_ENV') return noEnvSlots ? `${NO_ENV_STEP}: ${noEnvSlots}` : NO_ENV_STEP
  return null
}

// Every bucket is present (0 included) so the strip always shows the same counts. A FIXED still awaiting its owner
// counts as awaitingOwner, not FIXED; a pilot verdict or no verdict is other.
const BUCKETS = Object.freeze(['FIXED', 'NOT_FIXED', 'BLOCKED', 'NOT_TESTABLE', 'SKIPPED', 'NO_ENV'])
export const bucketOf = ({ latestVerdict, jiraSettle }) => {
  if (latestVerdict === 'FIXED' && jiraSettle?.outcome === 'awaiting-owner') return 'awaitingOwner'
  return BUCKETS.includes(latestVerdict) ? latestVerdict : 'other'
}
const zeroMix = () => ({ FIXED: 0, awaitingOwner: 0, NOT_FIXED: 0, BLOCKED: 0, NOT_TESTABLE: 0, SKIPPED: 0, NO_ENV: 0, other: 0 })

export const verdictMixOf = (defects) => defects.map(bucketOf).reduce((mix, b) => ({ ...mix, [b]: mix[b] + 1 }), zeroMix())
