const accountIds = (approval) => Array.isArray(approval?.activeAccountIds)
  ? approval.activeAccountIds.filter((accountId) => typeof accountId === 'string' && accountId)
  : []

export const evaluateSupportOnly = ({ comments, approval }) => {
  const approvedAccounts = accountIds(approval)
  const hydratedComments = Array.isArray(comments) ? comments : []
  if (!approval?.approved || approvedAccounts.length === 0 || hydratedComments.length === 0) return false
  const allowed = new Set(approvedAccounts)
  return hydratedComments.every((comment) => allowed.has(comment?.author?.accountId))
}
