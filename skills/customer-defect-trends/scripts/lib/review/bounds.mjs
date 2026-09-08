export function bonferroniAlpha({ totalAlpha = 0.05, k }) {
  if (!Number.isFinite(k) || k < 1) throw new Error('k must be >= 1')
  return totalAlpha / k
}

function logChoose(n, k) {
  if (k < 0 || k > n) return Number.NEGATIVE_INFINITY
  const m = Math.min(k, n - k)
  let logC = 0
  for (let i = 1; i <= m; i += 1) logC += Math.log(n - m + i) - Math.log(i)
  return logC
}

function logPmf(n, k, p) {
  if (p <= 0) return k === 0 ? 0 : Number.NEGATIVE_INFINITY
  if (p >= 1) return k === n ? 0 : Number.NEGATIVE_INFINITY
  return logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p)
}

function survival(n, successes, p) {
  let maxLog = Number.NEGATIVE_INFINITY
  const logs = []
  for (let k = successes; k <= n; k += 1) {
    const value = logPmf(n, k, p)
    logs.push(value)
    if (value > maxLog) maxLog = value
  }
  if (maxLog === Number.NEGATIVE_INFINITY) return 0
  let sum = 0
  for (const value of logs) sum += Math.exp(value - maxLog)
  return Math.exp(maxLog + Math.log(sum))
}

export function oneSidedBinomialLowerBound({ successes, n, alpha }) {
  if (!(n >= 1)) return null
  if (successes <= 0) return 0
  if (successes >= n) return alpha ** (1 / n)
  let lo = 0
  let hi = 1
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2
    if (survival(n, successes, mid) > alpha) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

export const isCorrectnessSuccess = (row) =>
  row.originalCorrect === true && row.unresolved !== true && row.eligibilityError !== true

const noValidBound = (n, successes) => ({
  qualified: false,
  bound: null,
  n,
  successes,
  reason: 'no-valid-bound',
})

export function hasIndependentBinomialDesign(design) {
  if (design?.method !== 'independent-binomial') return false
  if (design.weighted === true || design.clustered === true) return false
  if (design.dependence) return false
  return true
}

export function qualifyGroup({ outcomes = [], design, k, totalAlpha = 0.05 }) {
  const n = outcomes.length
  const successes = outcomes.filter(isCorrectnessSuccess).length
  if (!hasIndependentBinomialDesign(design)) return noValidBound(n, successes)
  const alpha = bonferroniAlpha({ totalAlpha, k })
  const bound = oneSidedBinomialLowerBound({ successes, n, alpha })
  return {
    qualified: bound != null && bound >= 0.95,
    bound,
    n,
    successes,
  }
}
