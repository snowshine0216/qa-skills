import { actualInstant } from '../../review/contract.mjs'
import { requireReport } from '../shared/contract.mjs'

export function monthlyPeriod(start, asOf) {
  requireReport(typeof start === 'string' && /^\d{4}-\d{2}-01T00:00:00\+08:00$/.test(start) && actualInstant(asOf), 'INVALID_PERIOD')
  const local = new Date(Date.parse(start) + 8 * 3600000)
  requireReport(Number.isFinite(local.getTime()) && local.toISOString().slice(0, 10) === start.slice(0, 10), 'INVALID_PERIOD')
  local.setUTCMonth(local.getUTCMonth() + 1)
  const end = local.toISOString().slice(0, 10) + 'T00:00:00+08:00'
  requireReport(Date.parse(asOf) >= Date.parse(start) && Date.parse(asOf) <= Date.parse(end), 'INVALID_PERIOD')
  return { start, end, timezone: 'Asia/Shanghai', boundary: 'half-open', partial: Date.parse(asOf) < Date.parse(end) }
}
