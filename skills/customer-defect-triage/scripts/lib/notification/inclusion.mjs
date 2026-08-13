const CONFIRMED = new Set(['success', 'confirmed', 'included'])

export const isConfirmedDelivery = (status) => CONFIRMED.has(status)

export const recordInclusionReceipt = ({ actionId, channel, receipt, now } = {}) => {
  if (!isConfirmedDelivery(receipt?.status)) return null
  return Object.freeze({
    kind: 'inclusion',
    actionId,
    channel,
    status: 'success',
    recordedAt: now ?? receipt?.recordedAt ?? null,
  })
}

export const channelHasInclusion = (receipts, actionId, channel) =>
  (receipts ?? []).some((receipt) =>
    receipt.actionId === actionId && receipt.channel === channel && isConfirmedDelivery(receipt.status))

export const markActionsIncluded = (actions, actionIds, channel) =>
  Object.freeze((actions ?? []).map((action) => {
    if (!(actionIds ?? []).includes(action.actionId) || (action.includedBy ?? []).includes(channel)) {
      return action
    }
    return Object.freeze({ ...action, includedBy: Object.freeze([...(action.includedBy ?? []), channel]) })
  }))

export const partitionUnsummarized = (actions, channel, { start, end }) => {
  const eligible = (actions ?? []).filter((action) => !(action.includedBy ?? []).includes(channel))
  return Object.freeze({
    primary: Object.freeze(eligible.filter((action) => action.at >= start && action.at <= end)),
    carried: Object.freeze(eligible.filter((action) => action.at < start)),
  })
}
