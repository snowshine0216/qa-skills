// Automation TC id extraction with suffix expansion. Pure.
// Ids: TC<4+ digits>[_<n>] or <JIRA-KEY>_<n> (a case under a ticket). "TC-01" and bare Jira keys
// ("BCIN-10483", a defect) are not ids. Expansions apply only directly after an id:
//   "TC99187_04 / _05"   → TC99187_04, TC99187_05
//   "BCIN-6530_04/05/06" → BCIN-6530_04, _05, _06
//   "TC90087_02-05"      → TC90087_02 … TC90087_05
//   "TC90863_*"          → TC90863_* (a wildcard the report did not expand; kept as one id)
const ID = String.raw`(?:TC\d{4,}|[A-Z][A-Z0-9]+-\d+)`
const TOKEN = new RegExp(String.raw`(${ID})_(\*|\d+)(?:-(\d+)(?!\d))?((?:\s*\/\s*_?\d+(?!\d))*)|(TC\d{4,})(?![\d_])|[,]\s*_(\d+)`, 'g')
const MAX_RANGE = 50

const pad = (n, width) => String(n).padStart(width, '0')

const rangeOf = (base, from, to) => {
  const [a, b] = [Number(from), Number(to)]
  if (!(b > a) || b - a > MAX_RANGE) return [`${base}_${from}`]
  return Array.from({ length: b - a + 1 }, (_, i) => `${base}_${pad(a + i, from.length)}`)
}

const slashTail = (base, tail) => [...(tail ?? '').matchAll(/_?(\d+)/g)].map((m) => `${base}_${m[1]}`)

const idsOf = (match) => {
  const [, base, suffix, rangeEnd, tail, bare, comma] = match
  if (bare) return { ids: [bare], prefix: null }
  if (comma) return { ids: [], comma }
  const head = rangeEnd ? rangeOf(base, suffix, rangeEnd) : [`${base}_${suffix}`]
  return { ids: [...head, ...slashTail(base, tail)], prefix: suffix === '*' ? null : base }
}

export const extractTcIds = (text) => {
  const { ids } = [...String(text ?? '').matchAll(TOKEN)].reduce((acc, match) => {
    const next = idsOf(match)
    if (next.comma) return acc.prefix ? { ...acc, ids: [...acc.ids, `${acc.prefix}_${next.comma}`] } : acc
    return { ids: [...acc.ids, ...next.ids], prefix: next.prefix }
  }, { ids: [], prefix: null })
  return [...new Set(ids)]
}
