// Pure: Library logins a ticket names in its text ("login with tqmsuser/ddset", "User: x Password: y"),
// and the QA_LIBRARY_<SLOT>_* keys strategy-test's account gate reads for them.

const TOKEN = '([^\\s/,;:()]+)'
const PATTERNS = [
  new RegExp(`\\b(?:log ?in|sign ?in)\\s+(?:with|as|using)\\s+${TOKEN}\\s*/\\s*([^\\s,;()]+)`, 'gi'),
  new RegExp(`\\b(?:credentials?|user(?:name)?\\s*/\\s*password)\\s*[:=]\\s*${TOKEN}\\s*/\\s*([^\\s,;()]+)`, 'gi'),
  new RegExp(`\\buser(?:name)?\\s*[:=]\\s*${TOKEN}[\\s,;]+(?:password|pwd|pass)\\s*[:=]\\s*([^\\s,;()]+)`, 'gi'),
]
const BLANK = new RegExp(`\\b(?:log ?in|sign ?in)\\s+(?:with|as|using)\\s+${TOKEN}\\s+(?:with\\s+)?(?:a\\s+)?(?:blank|empty|no)\\s+password`, 'gi')

const trimPunct = (text) => text.replace(/[.,;:)]+$/, '')

const hits = (text) => [
  ...PATTERNS.flatMap((re) => [...text.matchAll(re)].map((m) => ({ at: m.index, user: m[1], pass: trimPunct(m[2]) }))),
  ...[...text.matchAll(BLANK)].map((m) => ({ at: m.index, user: m[1], pass: '' })),
]

export const extractAccounts = (text) => {
  if (typeof text !== 'string' || text === '') return []
  const sorted = hits(text).sort((a, b) => a.at - b.at)
  const seen = new Set()
  return sorted.filter(({ user }) => !seen.has(user) && seen.add(user)).map(({ user, pass }) => ({ user, pass }))
}

export const accountPrefix = (slot) => `QA_LIBRARY_${slot}`

export const dotenvLines = (slot, { user, pass }, url) => [
  `${accountPrefix(slot)}_USER=${user}`,
  `${accountPrefix(slot)}_PASS=${pass}`,
  ...(url ? [`${accountPrefix(slot)}_URL=${url}`] : []),
]

export const maskAccount = ({ user, pass }) => ({ user, pass: pass === '' ? '(blank)' : '***' })
