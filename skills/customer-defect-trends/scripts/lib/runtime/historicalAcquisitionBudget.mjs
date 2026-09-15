const deny = (reason, snapshot) => ({
  allowed: false, reason, ...snapshot, duplicate: false,
})

const spendableOf = (limits) => Math.max(0, limits.requestCeiling - (limits.requestReservation ?? 0))

const snapshotOf = (ctx) => Object.freeze({
  requestCount: ctx.requestCount, fileCount: ctx.fileCount,
  conversionCount: ctx.conversionCount, charges: [...ctx.charges],
})

function chargeArtifact(ctx, { family, kind, contentId }) {
  const current = snapshotOf(ctx)
  const key = `${kind}:${contentId}`
  if (ctx.seen.has(key)) {
    return {
      allowed: true, duplicate: true, requestCount: ctx.requestCount,
      fileCount: ctx.fileCount, conversionCount: ctx.conversionCount,
    }
  }
  ctx.seen.set(key, true)
  if (kind === 'file') {
    if (ctx.fileCount >= (ctx.limits.localLimits?.maxFiles ?? Number.POSITIVE_INFINITY)) {
      return deny('file-ceiling', current)
    }
    ctx.fileCount += 1
    ctx.requestCount += 1
  } else ctx.conversionCount += 1
  ctx.charges.push(Object.freeze({ family, kind, contentId }))
  return {
    allowed: true, duplicate: false, requestCount: ctx.requestCount,
    fileCount: ctx.fileCount, conversionCount: ctx.conversionCount,
  }
}

function chargeRequest(ctx, { family, kind = 'request', isRetry = false, logicalId }) {
  const current = snapshotOf(ctx)
  const ceiling = ctx.limits.providerCeilings?.[family] ?? Number.POSITIVE_INFINITY
  if ((ctx.familyCounts[family] ?? 0) >= ceiling) {
    return deny(family === 'github' ? 'github-ceiling' : `${family}-ceiling`, current)
  }
  if (isRetry) {
    const used = ctx.retries.get(logicalId) ?? 0
    if (used >= (ctx.limits.retryCeiling ?? 0)) return deny('retry-ceiling', current)
    ctx.retries.set(logicalId, used + 1)
  }
  if (ctx.requestCount >= spendableOf(ctx.limits)) return deny('request-ceiling', current)
  ctx.requestCount += 1
  ctx.familyCounts[family] = (ctx.familyCounts[family] ?? 0) + 1
  ctx.charges.push(Object.freeze({ family, kind, isRetry, logicalId }))
  return {
    allowed: true, duplicate: false, requestCount: ctx.requestCount,
    fileCount: ctx.fileCount, conversionCount: ctx.conversionCount,
  }
}

function chargeOnce(ctx, input = {}) {
  const current = snapshotOf(ctx)
  if (ctx.now() - ctx.startedAt >= ctx.limits.elapsedMs) return deny('elapsed-ceiling', current)
  if (input.kind === 'file' || input.kind === 'conversion') return chargeArtifact(ctx, input)
  return chargeRequest(ctx, input)
}

function familyOf(url, options = {}) {
  if (options.family) return options.family
  const path = String(url)
  if (path.includes('/api/plan')) return 'portal-plan'
  if (path.includes('github')) return 'github'
  return 'confluence-page'
}

function wrapChargedFetch(fetchImpl, ctx) {
  return async (url, options = {}) => {
    const charged = chargeOnce(ctx, { family: familyOf(url, options), kind: 'request' })
    if (!charged.allowed) throw new Error(charged.reason)
    const { family: _family, logicalId: _logicalId, ...init } = options
    return fetchImpl(url, init)
  }
}

export function createHistoricalAcquisitionBudget({ limits, now = Date.now } = {}) {
  const ctx = {
    now, limits, startedAt: now(), charges: [], retries: new Map(), seen: new Map(),
    familyCounts: Object.create(null), requestCount: 0, fileCount: 0, conversionCount: 0,
  }
  return {
    charge: (input) => chargeOnce(ctx, input),
    snapshot: () => snapshotOf(ctx),
    wrapFetch: (fetchImpl) => wrapChargedFetch(fetchImpl, ctx),
  }
}
