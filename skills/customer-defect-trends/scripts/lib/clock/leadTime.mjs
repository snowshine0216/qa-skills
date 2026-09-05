const MS_PER_DAY = 86400000

const parseClock = (value) => {
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export function leadTimeDays(record) {
  if (record?.statusCategory !== 'done') return null
  const createdMs = parseClock(record.created)
  const doneMs = parseClock(record.firstToDoneAt)
  if (createdMs === null || doneMs === null) return null
  return (doneMs - createdMs) / MS_PER_DAY
}

const medianDays = (sorted) => {
  const n = sorted.length
  const mid = Math.floor(n / 2)
  if (n % 2 === 1) return sorted[mid]
  return (sorted[mid - 1] + sorted[mid]) / 2
}

const p75Days = (sorted) => {
  const rank = Math.ceil(0.75 * sorted.length)
  return sorted[rank - 1]
}

export function aggregateLeadTime(days) {
  const nDone = days.length
  if (nDone === 0) return { nDone: 0, medianDays: null, p75Days: null }
  const sorted = [...days].sort((a, b) => a - b)
  return {
    nDone,
    medianDays: medianDays(sorted),
    p75Days: p75Days(sorted),
  }
}
