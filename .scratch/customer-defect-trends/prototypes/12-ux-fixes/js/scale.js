export function linearWidth(value, max) {
  if (!max || value <= 0) return 0
  return Math.max(2, Math.round((value / max) * 100))
}

export function logWidth(value, max) {
  if (!max || value <= 0) return 0
  const n = Math.log10(value + 1) / Math.log10(max + 1)
  return Math.max(2, Math.round(n * 100))
}

export function maxOf(values) {
  return Math.max(1, ...values)
}
