import { WITHDRAWAL_REASONS } from './schema.mjs'

export function withdrawClaim({ action, reason, evidence, withdrawnAt = null } = {}) {
  if (!WITHDRAWAL_REASONS.includes(reason)) {
    return { withdrawn: false, reason: 'unknown-withdrawal-reason' }
  }
  const priorHistory = Array.isArray(action?.history) ? action.history : []
  const withdrawal = { type: 'withdrawal', reason, evidence, withdrawnAt }
  return {
    withdrawn: true,
    action: {
      ...action,
      state: 'withdrawn',
      currentClaim: {
        status: 'withdrawn',
        reason,
        evidence,
        withdrawnAt,
      },
      history: [...priorHistory, withdrawal],
    },
  }
}
