// Pure: parse a user-typed selection string ("all" | "none" | "" | "1,3,5") into
// a sorted de-duplicated array of valid 1-based indices bounded by totalCount.

export function parseUserSelection(input, totalCount) {
  const trimmed = (input || '').trim().toLowerCase()
  if (trimmed === '' || trimmed === 'none') return []
  if (trimmed === 'all') return Array.from({ length: totalCount }, (_, i) => i + 1)

  const seen = new Set()
  for (const rawToken of trimmed.split(',')) {
    const token = rawToken.trim()
    if (!/^\d+$/.test(token)) continue  // reject hex, floats, signs, non-digits
    const n = Number(token)
    if (n < 1 || n > totalCount) continue
    seen.add(n)
  }
  return [...seen].sort((a, b) => a - b)
}
