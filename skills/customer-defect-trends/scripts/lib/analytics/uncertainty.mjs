const METHOD = 'simultaneous-exact-binomial-clopper-pearson'
const DEFAULT_FAMILYWISE = 0.05
const BISECT_STEPS = 80

function binomialCdf(n, k, p) {
  if (k < 0) return 0
  if (k >= n) return 1
  if (p <= 0) return 1
  if (p >= 1) return 0
  const odds = p / (1 - p)
  const terms = Array.from({ length: k + 1 }, (_, index) => index).reduce((acc, index) => {
    if (index === 0) return acc
    const prev = acc[acc.length - 1]
    return [...acc, prev * ((n - index + 1) / index) * odds]
  }, [(1 - p) ** n])
  return terms.reduce((sum, term) => sum + term, 0)
}

function bisectDecreasing(evaluate, target) {
  const step = (lo, hi, remaining) => {
    if (remaining === 0) return (lo + hi) / 2
    const mid = (lo + hi) / 2
    return evaluate(mid) > target ? step(mid, hi, remaining - 1) : step(lo, mid, remaining - 1)
  }
  return step(0, 1, BISECT_STEPS)
}

function upperBound(events, n, tail) {
  if (events === n) return 1
  if (events === 0) return 1 - tail ** (1 / n)
  return bisectDecreasing((p) => binomialCdf(n, events, p), tail)
}

function lowerBound(events, n, tail) {
  if (events === 0) return 0
  if (events === n) return tail ** (1 / n)
  return bisectDecreasing((p) => binomialCdf(n, events - 1, p), 1 - tail)
}

export function exactBinomialInterval(events, n, alpha) {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    return { status: 'rejected', reason: 'invalid-events', lo: null, hi: null }
  }
  if (n === 0) {
    return { status: 'not-evaluable', reason: 'n-zero', lo: null, hi: null, alpha }
  }
  if (!Number.isInteger(events) || events < 0 || events > n) {
    return { status: 'rejected', reason: 'invalid-events', lo: null, hi: null }
  }
  const tail = alpha / 2
  const lo = lowerBound(events, n, tail)
  const hi = upperBound(events, n, tail)
  return {
    status: 'computed',
    reason: null,
    method: METHOD,
    alpha,
    tailAlpha: tail,
    lo,
    hi,
    loKind: 'finite',
    hiKind: 'finite',
  }
}

function armPolicy(policy = {}) {
  const familywiseAlpha = policy.familywiseAlpha ?? DEFAULT_FAMILYWISE
  const armCount = policy.armCount
    ?? (policy.confirmatoryHypotheses === 4 ? 8 : 2)
  const perArmAlpha = familywiseAlpha / armCount
  return { familywiseAlpha, armCount, perArmAlpha, tailAlpha: perArmAlpha / 2, method: METHOD }
}

function intervalOf(events, n, perArmAlpha) {
  return exactBinomialInterval(events, n, perArmAlpha)
}

function differenceBounds(p1, p0) {
  return {
    lo: (p1.lo - p0.hi) * 100,
    hi: (p1.hi - p0.lo) * 100,
    loKind: 'finite',
    hiKind: 'finite',
    unit: 'percentage-points',
  }
}

function ratioBounds(p1, p0) {
  if (p0.hi === 0 && p0.lo === 0) {
    return {
      lo: null,
      hi: null,
      loKind: 'undefined',
      hiKind: 'undefined',
      loReason: 'zero-reference-upper-bound',
      hiReason: 'zero-reference-lower-bound',
    }
  }
  const lo = p0.hi === 0 ? null : p1.lo / p0.hi
  const hi = p0.lo === 0 ? null : p1.hi / p0.lo
  return {
    lo,
    hi,
    loKind: lo == null ? 'undefined' : 'finite',
    hiKind: hi == null ? 'unbounded' : 'finite',
    loReason: lo == null ? 'zero-reference-upper-bound' : null,
    hiReason: hi == null ? 'zero-reference-lower-bound' : null,
  }
}

export function simultaneousRiskBounds(table = {}, policy = {}) {
  const meta = armPolicy(policy)
  const n1 = (table.n11 ?? 0) + (table.n10 ?? 0)
  const n0 = (table.n01 ?? 0) + (table.n00 ?? 0)
  const p1 = intervalOf(table.n11 ?? 0, n1, meta.perArmAlpha)
  const p0 = intervalOf(table.n01 ?? 0, n0, meta.perArmAlpha)
  if (p1.status !== 'computed' || p0.status !== 'computed') {
    return { ...meta, status: 'not-evaluable', reason: p1.reason ?? p0.reason, p1, p0 }
  }
  return {
    ...meta,
    status: 'computed',
    p1,
    p0,
    riskDifference: differenceBounds(p1, p0),
    riskRatio: ratioBounds(p1, p0),
  }
}

export { METHOD as UNCERTAINTY_METHOD }
