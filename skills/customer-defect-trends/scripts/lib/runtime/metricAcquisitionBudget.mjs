const deny = (reason, snapshot) => ({ allowed: false, reason, snapshot })

export function chargeMetricAcquisitionBudget({ snapshot, limits, charge = {}, now, startedAt } = {}) {
  const current = {
    requestCount: snapshot.requestCount, fileCount: snapshot.fileCount,
    transportCount: snapshot.transportCount, charges: [...snapshot.charges],
  }
  if (now() - startedAt >= limits.maxElapsedMs) return deny('elapsed-ceiling', current)
  if (charge.kind === 'file') {
    if (current.fileCount >= limits.maxFiles) return deny('file-ceiling', current)
    return {
      allowed: true,
      snapshot: {
        ...current, fileCount: current.fileCount + 1,
        charges: [...current.charges, { ...charge, kind: 'file' }],
      },
    }
  }
  if (charge.isRetry && (snapshot.retries?.[charge.logicalId] ?? 0) >= (limits.retryCeiling ?? 1)) {
    return deny('retry-ceiling', current)
  }
  if (current.requestCount >= limits.maxRequests) return deny('request-ceiling', current)
  return {
    allowed: true,
    snapshot: {
      ...current, requestCount: current.requestCount + 1,
      charges: [...current.charges, { ...charge, kind: charge.kind ?? 'request' }],
    },
  }
}

export function queryKey(url) {
  const parsed = new URL(url)
  const query = [...parsed.searchParams.entries()].toSorted((left, right) => left[0].localeCompare(right[0]))
    .map(([key, value]) => `${key}=${value}`).join('&')
  return `GET ${parsed.pathname}${query ? `?${query}` : ''}`
}

export function pathOf(url) {
  try { return new URL(url).pathname } catch { return '' }
}

export function createMetricAcquisitionBudget({ limits, now = Date.now, trace = [] } = {}) {
  const startedAt = now()
  let snapshot = { requestCount: 0, fileCount: 0, transportCount: 0, charges: [], retries: {} }
  const attempts = new Map()
  function charge(input = {}) {
    const result = chargeMetricAcquisitionBudget({ snapshot, limits, charge: input, now, startedAt })
    if (result.allowed) {
      snapshot = {
        ...result.snapshot,
        retries: input.isRetry
          ? { ...snapshot.retries, [input.logicalId]: (snapshot.retries[input.logicalId] ?? 0) + 1 }
          : snapshot.retries,
        transportCount: snapshot.transportCount,
      }
      trace.push({ type: 'charge', ...input })
    }
    return { allowed: result.allowed, reason: result.reason, snapshot: { ...snapshot, charges: [...snapshot.charges] } }
  }
  function wrapFetch(fetchImpl, { declaredPathnames = [] } = {}) {
    const declared = new Set(declaredPathnames)
    return async (url, init = {}) => {
      const pathname = pathOf(url)
      if (declared.size > 0 && !declared.has(pathname)) throw new Error('redirect-blocked')
      const key = queryKey(url)
      const used = attempts.get(key) ?? 0
      if (used >= 2) throw new Error('retry-blocked')
      const billed = charge({ family: 'confluence-page', kind: 'request', isRetry: used > 0, logicalId: key })
      if (!billed.allowed) throw new Error(billed.reason ?? 'request-ceiling')
      attempts.set(key, used + 1)
      trace.push({ type: 'io', url: String(url) })
      snapshot = { ...snapshot, transportCount: snapshot.transportCount + 1 }
      const signal = init.signal ?? AbortSignal.timeout(limits.singleRequestTimeoutMs)
      return fetchImpl(url, { ...init, signal, redirect: 'manual' })
    }
  }
  return {
    charge,
    wrapFetch,
    snapshot: () => ({ ...snapshot, charges: [...snapshot.charges], transportCount: snapshot.transportCount }),
    trace,
  }
}
