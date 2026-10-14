import { requireReport } from '../shared/contract.mjs'

const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const numeric = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eE][+-]?\\d+)?'
const token = `(${numeric}|null)`
const boundary = '(?=$|[\\s,;]|\\.(?!\\d))'
const number = value => value === 'null' ? null : Number(value)
function scalarMatches(value, expected) {
  const pair = String(expected).match(new RegExp(`^${token}/${token}$`))
  if (pair) {
    const actual = value.match(new RegExp(`^${token}/${token}${boundary}`))
    return Boolean(actual && number(actual[1]) === number(pair[1]) && number(actual[2]) === number(pair[2]))
  }
  const days = String(expected).match(new RegExp(`^${token} days$`))
  if (days || typeof expected === 'number') {
    const actual = value.match(new RegExp(`^${token}${days ? ' days' : ''}${boundary}`))
    return Boolean(actual && number(actual[1]) === (days ? number(days[1]) : expected))
  }
  return new RegExp(`^${literal(String(expected))}${boundary}`).test(value)
}
function claimedValues(text, label) {
  return [...text.matchAll(new RegExp(`${literal(label)}:\\s*`, 'g'))]
    .map(match => text.slice(match.index + match[0].length).split('\n')[0].trim())
}
export const hasScalarClaim = (text, label, expected) => claimedValues(text, label).some(value => scalarMatches(value, expected))
function assertClaims(text, label, expected, linkedSummary = false) {
  for (const value of claimedValues(text, label)) {
    const link = linkedSummary && /^see \[[^\]]+\]\(#baseline-and-measurement\)(?:\. Source: q4:[^\s]+)?$/.test(value)
    requireReport(link || scalarMatches(value, expected), 'INVALID_CUSTOMER_FACT_CLAIM')
  }
}
export function inlineSummary(text, quarter) {
  const pattern = `\\bQ3 known eligible${token},\\s*Fixed${token},\\s*valid sample${token},\\s*median/p75=${token}/${token}${boundary}`
  const rows = [...text.matchAll(new RegExp(pattern, 'g'))]
  const expected = [quarter.eligible, quarter.fixed, quarter.sample, quarter.median, quarter.p75]
  requireReport(rows.every(row => expected.every((value, index) => number(row[index + 1]) === value)), 'INVALID_CUSTOMER_FACT_CLAIM')
  return rows.length > 0
}
export function validateKnownClaims(text, projection) {
  const q3 = projection.quarters.Q3
  assertClaims(text, projection.metric, `${q3.median} days`, true)
  inlineSummary(text, q3)
  for (const key of ['Q3', 'Q4']) {
    const q = projection.quarters[key]
    for (const [label, expected] of [['known eligible', q.eligible], ['Fixed', q.fixed], ['valid sample', q.sample],
      ['median/p75', `${q.median}/${q.p75}`], ['cutoff', q.cutoff], ['maturity', q.maturity],
      ['unknown membership/state', `${q.unknownMembership}/${q.unknownState}`]]) {
      assertClaims(text, `${key} ${label}`, expected)
    }
  }
}
