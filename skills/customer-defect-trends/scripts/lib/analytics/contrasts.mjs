const asFlag = (value) => value === true

const increment = (counts, key) => ({ ...counts, [key]: counts[key] + 1 })

const rate = (events, n) => (n === 0 ? null : events / n)

const emptyGroup = (groups) => Object.values(groups).some((group) => group.n === 0)

export function twoByTwo({ rows } = {}) {
  const counts = (rows ?? []).reduce((acc, row) => {
    const factor = asFlag(row.factor) ? '1' : '0'
    const outcome = asFlag(row.outcome) ? '1' : '0'
    return increment(acc, `${factor}${outcome}`)
  }, { '11': 0, '10': 0, '01': 0, '00': 0 })
  const n11 = counts['11']
  const n10 = counts['10']
  const n01 = counts['01']
  const n00 = counts['00']
  const n1 = n11 + n10
  const n0 = n01 + n00
  const p1 = rate(n11, n1)
  const p0 = rate(n01, n0)
  const missingGroup = n1 === 0 || n0 === 0
  const zeroReference = p0 === 0
  const riskDifference = p1 == null || p0 == null ? null : (p1 - p0) * 100
  const riskRatio = n1 === 0 || n0 === 0 || n01 === 0 ? null : (n11 * n0) / (n01 * n1)
  return {
    n11,
    n10,
    n01,
    n00,
    p1,
    p0,
    riskDifference,
    riskRatio,
    status: missingGroup || zeroReference ? 'not-estimable' : 'computed',
    reason: missingGroup ? 'empty-group' : (zeroReference ? 'zero-reference-events' : null),
  }
}

const groupOf = (events, nonEvents) => {
  const n = events + nonEvents
  return { events, nonEvents, n, p: rate(events, n) }
}

export function twoFactorInteraction({ rows } = {}) {
  const counts = (rows ?? []).reduce((acc, row) => {
    const a = asFlag(row.a) ? '1' : '0'
    const b = asFlag(row.b) ? '1' : '0'
    const side = asFlag(row.outcome) ? 'events' : 'nonEvents'
    const key = `${a}${b}`
    return { ...acc, [key]: increment(acc[key], side) }
  }, {
    '00': { events: 0, nonEvents: 0 },
    '01': { events: 0, nonEvents: 0 },
    '10': { events: 0, nonEvents: 0 },
    '11': { events: 0, nonEvents: 0 },
  })
  const groups = {
    '00': groupOf(counts['00'].events, counts['00'].nonEvents),
    '01': groupOf(counts['01'].events, counts['01'].nonEvents),
    '10': groupOf(counts['10'].events, counts['10'].nonEvents),
    '11': groupOf(counts['11'].events, counts['11'].nonEvents),
  }
  const missing = emptyGroup(groups)
  const p00 = groups['00'].p
  const p01 = groups['01'].p
  const p10 = groups['10'].p
  const p11 = groups['11'].p
  const additiveContrast = missing || p00 == null || p01 == null || p10 == null || p11 == null
    ? null
    : (p11 - p10) - (p01 - p00)
  return {
    groups,
    additiveContrast,
    status: missing ? 'not-estimable' : 'computed',
    reason: missing ? 'empty-group' : null,
  }
}
