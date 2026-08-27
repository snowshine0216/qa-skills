const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasToken = (haystack, token) =>
  new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?:[^a-z0-9]|$)`).test(haystack)

const hasPhrase = (haystack, phrase) => haystack.includes(phrase)

const matchesAny = (haystack, { tokens = [], phrases = [] } = {}) =>
  tokens.some((token) => hasToken(haystack, token))
  || phrases.some((phrase) => hasPhrase(haystack, phrase))

const SXIONG = Object.freeze({
  tokens: Object.freeze(['qiong', 'wjiang', 'irene', 'menglu', 'lulu']),
  phrases: Object.freeze([]),
})

const YAOLLI = Object.freeze({
  tokens: Object.freeze(['xiaoning', 'mengyuan', 'nshen']),
  phrases: Object.freeze(['season shen', 'ni (season)']),
})

const displayNameOf = (assignee) => {
  if (typeof assignee === 'string') return assignee
  return assignee?.displayName ?? null
}

export const cssLeadName = (assignee) => {
  const haystack = String(displayNameOf(assignee) ?? '').trim().toLowerCase()
  if (!haystack || haystack === 'unassigned') return null
  if (matchesAny(haystack, SXIONG)) return 'sxiong'
  if (matchesAny(haystack, YAOLLI)) return 'yaolli'
  return null
}
