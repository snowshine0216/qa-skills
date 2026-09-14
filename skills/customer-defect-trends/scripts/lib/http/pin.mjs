export function pinFields(current) {
  return {
    snapshotId: current?.snapshotId ?? null,
    reviewRevision: Number.isFinite(current?.reviewRevision) ? current.reviewRevision : 0,
    refreshStatus: current?.refreshStatus ?? null,
    fullRefreshComplete: current?.fullRefreshComplete === true,
  }
}

export function withPin(payload, current) {
  if (payload == null || payload.error) return payload
  return { ...payload, ...pinFields(current) }
}

export async function currentFrom(options = {}) {
  if (Object.hasOwn(options, 'current')) return options.current
  if (typeof options.readCurrent === 'function') return options.readCurrent()
  return null
}
