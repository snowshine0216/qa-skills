export function pinFields(current, context = null) {
  return {
    snapshotId: context?.snapshotId ?? current?.snapshotId ?? null,
    reviewRevision: Number.isFinite(context?.reviewRevision)
      ? context.reviewRevision
      : (Number.isFinite(current?.reviewRevision) ? current.reviewRevision : 0),
    refreshStatus: current?.refreshStatus ?? null,
    fullRefreshComplete: current?.fullRefreshComplete === true,
  }
}

export function withPin(payload, current, context = payload?.context ?? null) {
  if (payload == null || payload.error) return payload
  return {
    ...payload,
    ...pinFields(current, context),
    ...(context ? { context } : {}),
    ...(context?.featureRelease != null ? { featureRelease: context.featureRelease } : {}),
    ...(context?.bundleVersion != null ? { bundleVersion: context.bundleVersion } : {}),
  }
}

export async function currentFrom(options = {}) {
  if (Object.hasOwn(options, 'current')) return options.current
  if (typeof options.readCurrent === 'function') return options.readCurrent()
  return null
}
