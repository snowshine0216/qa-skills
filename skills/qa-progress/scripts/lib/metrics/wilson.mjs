export function wilson(k, n) {
  if (!Number.isSafeInteger(k) || !Number.isSafeInteger(n) || k < 0 || n < 0 || k > n) throw new Error('INVALID_COMPONENTS')
  if (!n) return null
  const z = 1.959964, squared = z * z, p = k / n, scale = 1 + squared / n
  const centre = (p + squared / (2 * n)) / scale
  const radius = z * Math.sqrt(p * (1 - p) / n + squared / (4 * n * n)) / scale
  return { k, n, z, lower: k === 0 ? 0 : Math.max(0, centre - radius), upper: k === n ? 1 : Math.min(1, centre + radius) }
}
