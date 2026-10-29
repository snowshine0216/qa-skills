import { projectVerificationEvidence } from '../../../../lib/rtt/verification/project.mjs'
import { projectRttRange } from '../../../../lib/rtt/verification/range.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'

export function source({ id = '42', site = 'alpha.atlassian.net', comment = 'e2', day = '27', outcome = 'pass',
  observed = '2026-10-30T00:00:00Z', sourceId = 'proof', recordId, terminal = true,
  created = `2026-10-${day}T10:00:00+0800` } = {}) {
  return { site, sourceId, observedAt: observed, ...(recordId ? { recordId } : {}),
    issue: { id, key: `QA-${id}`, self: `https://${site}/rest/api/3/issue/${id}`, fields: { labels: [`ai-verify-${outcome}`] } },
    comments: { status: terminal ? 'complete' : 'partial', terminalReached: terminal,
      entries: [{ id: comment, body: `ai-verify: ${outcome}`, created }] },
    history: { status: 'complete', terminalReached: true, entries: [] } }
}
export const project = observations => projectVerificationEvidence({ observations }).events
export const range = (events, start = '2026-10-26', end = '2026-10-27') =>
  projectRttRange({ events, window: calendarRange(start, end) })
export const orders = values => values.length < 2 ? [values] : values.flatMap((value, index) =>
  orders(values.filter((_, other) => index !== other)).map(rest => [value, ...rest]))
